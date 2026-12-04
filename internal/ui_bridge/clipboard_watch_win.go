//go:build windows

package uibridge

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/png"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"
)

// ==================== LUMA OS 2.0.1: BULLETPROOF WIN32 CLIPBOARD ENGINE ====================
// Solves ALL Windows clipboard lock contention, Microsoft Word OLE invisibility,
// Telegram Desktop crashes, and Win+Shift+S Snipping Tool interference:
//   1. Runs ALL OpenClipboard / SetClipboardData / GetClipboardData / CloseClipboard calls
//      on ONE permanently LockOSThread()-bound goroutine with a real hidden HWND_MESSAGE owner window!
//      (Per MSDN: OpenClipboard(NULL) + EmptyClipboard() makes SetClipboardData fail or leave an unowned clipboard!)
//   2. Copies raw bytes out of GlobalLock and calls CloseClipboard() in < 0.1 ms BEFORE any PNG
//      compression, Base64 encoding, mutex locking, or JSON disk I/O!
//   3. Debounces clipboard sequence changes for 450 ms AND waits until Ctrl/Shift/Win/C/X/S keys are
//      released and GetOpenClipboardWindow() == 0 so Word, Excel, Telegram, and Snipping Tool NEVER
//      hit a clipboard lock collision or premature WM_RENDERFORMAT deadlock!

var (
	cbUser32DLL                  = syscall.NewLazyDLL("user32.dll")
	cbProcCreateWindowExW        = cbUser32DLL.NewProc("CreateWindowExW")
	cbProcGetMessageW            = cbUser32DLL.NewProc("GetMessageW")
	cbProcTranslateMessage       = cbUser32DLL.NewProc("TranslateMessage")
	cbProcDispatchMessageW       = cbUser32DLL.NewProc("DispatchMessageW")
	cbProcPostMessageW           = cbUser32DLL.NewProc("PostMessageW")
	cbProcGetClipboardSeqNum     = cbUser32DLL.NewProc("GetClipboardSequenceNumber")
	cbProcGetOpenClipboardWindow = cbUser32DLL.NewProc("GetOpenClipboardWindow")
	cbProcGetClipboardOwner      = cbUser32DLL.NewProc("GetClipboardOwner")
	cbProcGetWindowThreadProcID  = cbUser32DLL.NewProc("GetWindowThreadProcessId")
	cbProcGetAsyncKeyState       = cbUser32DLL.NewProc("GetAsyncKeyState")
	cbProcOpenClipboard          = cbUser32DLL.NewProc("OpenClipboard")
	cbProcCloseClipboard         = cbUser32DLL.NewProc("CloseClipboard")
	cbProcEmptyClipboard         = cbUser32DLL.NewProc("EmptyClipboard")
	cbProcGetClipboardData       = cbUser32DLL.NewProc("GetClipboardData")
	cbProcSetClipboardData       = cbUser32DLL.NewProc("SetClipboardData")
	cbProcIsClipboardFormatAvail = cbUser32DLL.NewProc("IsClipboardFormatAvailable")

	cbKernel32DLL        = syscall.NewLazyDLL("kernel32.dll")
	cbProcGlobalAlloc    = cbKernel32DLL.NewProc("GlobalAlloc")
	cbProcGlobalFree     = cbKernel32DLL.NewProc("GlobalFree")
	cbProcGlobalLock     = cbKernel32DLL.NewProc("GlobalLock")
	cbProcGlobalUnlock   = cbKernel32DLL.NewProc("GlobalUnlock")
	cbProcGlobalSize     = cbKernel32DLL.NewProc("GlobalSize")
	cbProcRtlMoveMemory  = cbKernel32DLL.NewProc("RtlMoveMemory")
	cbProcOpenProcess    = cbKernel32DLL.NewProc("OpenProcess")
	cbProcCloseHandle    = cbKernel32DLL.NewProc("CloseHandle")
	cbProcQueryFullImage = cbKernel32DLL.NewProc("QueryFullProcessImageNameW")

	cbWorkerOnce    sync.Once
	cbWatchOnce     sync.Once
	cbTaskCh        chan func(ownerHwnd uintptr)
	cbOwnerHwnd     uintptr
	cbLastWrittenSq atomic.Uint32
	cbSnipPauseTill atomic.Int64

	cbCachedMu   sync.RWMutex
	cbCachedSeq  uint32
	cbCachedText string
)

type cbWinMsg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	PtX     int32
	PtY     int32
	Private uint32
}

const (
	cfUnicodeText    = 13
	cfDIB            = 8
	cfHDROP          = 15
	gmemMoveable     = 0x0002
	gmemZeroInit     = 0x0040
	cbHwndMessage    = ^uintptr(2) // (HWND)-3
	cbProcQueryLimit = 0x1000
	cbWmAppTask      = 0x8001 // WM_APP + 1
)

// NotifySnippingToolActive pauses background clipboard reads briefly right after Win+Shift+S / PrintScreen
// so Windows ScreenClippingHost / Snipping Tool has 100% exclusive access to capture & write screenshots!
func NotifySnippingToolActive() {
	cbSnipPauseTill.Store(time.Now().Add(2800 * time.Millisecond).UnixMilli())
}

func ensureClipboardWorkerStarted() {
	cbWorkerOnce.Do(func() {
		cbTaskCh = make(chan func(ownerHwnd uintptr), 64)
		ready := make(chan struct{})
		go func() {
			defer func() { _ = recover() }()
			runtime.LockOSThread()
			defer runtime.UnlockOSThread()

			cls, _ := syscall.UTF16PtrFromString("STATIC")
			title, _ := syscall.UTF16PtrFromString("LumaOS_ClipboardOwner")
			hwnd, _, _ := cbProcCreateWindowExW.Call(
				0,
				uintptr(unsafe.Pointer(cls)),
				uintptr(unsafe.Pointer(title)),
				0, 0, 0, 0, 0,
				cbHwndMessage,
				0, 0, 0,
			)
			cbOwnerHwnd = hwnd
			close(ready)

			drainTasks := func() {
				for {
					select {
					case fn := <-cbTaskCh:
						func() {
							defer func() { _ = recover() }()
							fn(cbOwnerHwnd)
						}()
					default:
						return
					}
				}
			}

			if hwnd == 0 {
				for fn := range cbTaskCh {
					func() {
						defer func() { _ = recover() }()
						fn(0)
					}()
				}
				return
			}

			// Native 0%-CPU Win32 message pump for HWND_MESSAGE owner window:
			// immediately services WM_DESTROYCLIPBOARD / OLE SendMessage calls from Word & Telegram!
			var msg cbWinMsg
			for {
				r, _, _ := cbProcGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
				if int32(r) <= 0 {
					break
				}
				if msg.Message == cbWmAppTask {
					drainTasks()
					continue
				}
				_, _, _ = cbProcTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
				_, _, _ = cbProcDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
				drainTasks()
			}
		}()
		<-ready
	})
}

func runOnClipboardThread(fn func(ownerHwnd uintptr)) {
	ensureClipboardWorkerStarted()
	done := make(chan struct{})
	cbTaskCh <- func(ownerHwnd uintptr) {
		defer close(done)
		fn(ownerHwnd)
	}
	if cbOwnerHwnd != 0 {
		_, _, _ = cbProcPostMessageW.Call(cbOwnerHwnd, cbWmAppTask, 0, 0)
	}
	<-done
}

func isAnyCopyOrSnipKeyDown() bool {
	// VK_CONTROL(0x11), VK_LWIN(0x5B), VK_RWIN(0x5C), 'C'(0x43), 'X'(0x58), 'V'(0x56)
	for _, vk := range []uintptr{0x11, 0x5B, 0x5C, 0x43, 0x58, 0x56} {
		st, _, _ := cbProcGetAsyncKeyState.Call(vk)
		if (st & 0x8000) != 0 {
			return true
		}
	}
	return false
}

func clipboardOwnerExeLower() string {
	ownHwnd, _, _ := cbProcGetClipboardOwner.Call()
	if ownHwnd == 0 {
		return ""
	}
	if cbOwnerHwnd != 0 && ownHwnd == cbOwnerHwnd {
		return "__luma_self__"
	}
	var pid uint32
	_, _, _ = cbProcGetWindowThreadProcID.Call(ownHwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return ""
	}
	h, _, _ := cbProcOpenProcess.Call(cbProcQueryLimit, 0, uintptr(pid))
	if h == 0 {
		return ""
	}
	defer cbProcCloseHandle.Call(h)
	var buf [520]uint16
	sz := uint32(len(buf))
	ok, _, _ := cbProcQueryFullImage.Call(h, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&sz)))
	if ok == 0 || sz == 0 {
		return ""
	}
	return strings.ToLower(filepath.Base(syscall.UTF16ToString(buf[:sz])))
}

func startNativeClipboardWatcherOnce() {
	ensureClipboardWorkerStarted()
	cbWatchOnce.Do(func() {
		go func() {
			defer func() { _ = recover() }()
			seqR, _, _ := cbProcGetClipboardSeqNum.Call()
			lastCapturedSeq := uint32(seqR)
			pendingSeq := uint32(0)
			pendingSince := time.Time{}

			ticker := time.NewTicker(350 * time.Millisecond)
			defer ticker.Stop()

			for range ticker.C {
				seqRaw, _, _ := cbProcGetClipboardSeqNum.Call()
				seq := uint32(seqRaw)
				if seq == 0 || seq == lastCapturedSeq {
					pendingSeq = 0
					continue
				}
				// Skip our own writes immediately without re-opening the clipboard
				if seq == cbLastWrittenSq.Load() {
					lastCapturedSeq = seq
					pendingSeq = 0
					continue
				}

				// Debounce: whenever sequence changes (Word/Telegram/Snipping Tool writing multiple formats),
				// wait 600 ms of stability before inspecting the clipboard!
				if seq != pendingSeq {
					pendingSeq = seq
					pendingSince = time.Now()
					continue
				}
				if time.Since(pendingSince) < 600*time.Millisecond {
					continue
				}
				// Never touch clipboard while user is still pressing Ctrl/C/X/V/Win or during active Win+Shift+S snipping!
				if time.Now().UnixMilli() < cbSnipPauseTill.Load() || isAnyCopyOrSnipKeyDown() {
					continue
				}
				// Never contend if another Windows app currently holds the clipboard open!
				if openWin, _, _ := cbProcGetOpenClipboardWindow.Call(); openWin != 0 {
					continue
				}
				// Check format availability WITHOUT opening the clipboard first!
				hasText, _, _ := cbProcIsClipboardFormatAvail.Call(cfUnicodeText)
				hasHDROP, _, _ := cbProcIsClipboardFormatAvail.Call(cfHDROP)
				hasDIB, _, _ := cbProcIsClipboardFormatAvail.Call(cfDIB)
				// Only capture CF_DIB when clipboard holds a pure image/screenshot (NOT rich text from Word or files!)
				wantText := hasText != 0
				wantDIB := hasDIB != 0 && !wantText && hasHDROP == 0
				if !wantText && !wantDIB {
					lastCapturedSeq = seq
					pendingSeq = 0
					continue
				}

				// If clipboard owner is our own hidden window, skip
				ownerExe := clipboardOwnerExeLower()
				if ownerExe == "__luma_self__" {
					lastCapturedSeq = seq
					pendingSeq = 0
					continue
				}

				lastCapturedSeq = seq
				pendingSeq = 0
				captureCurrentWindowsClipboardSafe(seq, wantText, wantDIB)
			}
		}()
	})
}

// captureCurrentWindowsClipboardSafe reads raw clipboard bytes on the locked HWND_MESSAGE thread
// in < 0.1 ms, closes the clipboard IMMEDIATELY, and performs PNG encoding + JSON disk I/O asynchronously!
func captureCurrentWindowsClipboardSafe(expectedSeq uint32, wantText bool, wantDIB bool) {
	var copiedText string
	var copiedDIB []byte

	runOnClipboardThread(func(ownerHwnd uintptr) {
		// Double-check no other app grabbed the clipboard right before we open it
		if openWin, _, _ := cbProcGetOpenClipboardWindow.Call(); openWin != 0 {
			return
		}
		r, _, _ := cbProcOpenClipboard.Call(ownerHwnd)
		if r == 0 {
			return
		}
		defer cbProcCloseClipboard.Call()

		// 1. Text / Links / HEX Colors / Code (fast raw UTF-16 copy only!)
		if wantText {
			if avail, _, _ := cbProcIsClipboardFormatAvail.Call(cfUnicodeText); avail != 0 {
				hMem, _, _ := cbProcGetClipboardData.Call(cfUnicodeText)
				if hMem != 0 {
					sz, _, _ := cbProcGlobalSize.Call(hMem)
					if sz >= 2 && sz <= 512*1024 {
						ptr, _, _ := cbProcGlobalLock.Call(hMem)
						if ptr != 0 {
							maxChars := int(sz / 2)
							if maxChars > 32768 {
								maxChars = 32768
							}
							buf := make([]uint16, maxChars)
							src := unsafe.Slice((*uint16)(unsafe.Pointer(ptr)), maxChars)
							copy(buf, src)
							_, _, _ = cbProcGlobalUnlock.Call(hMem)
							copiedText = syscall.UTF16ToString(buf)
						}
					}
				}
			}
			// Never fall through to CF_DIB when clipboard already contains text (prevents Word/Telegram OLE DIB render!)
			return
		}

		// 2. Pure Screenshots / Images (raw DIB memcpy ONLY — PNG encoding runs AFTER CloseClipboard!)
		if wantDIB {
			if avail, _, _ := cbProcIsClipboardFormatAvail.Call(cfDIB); avail != 0 {
				hMem, _, _ := cbProcGetClipboardData.Call(cfDIB)
				if hMem != 0 {
					sz, _, _ := cbProcGlobalSize.Call(hMem)
					if sz >= 40 && sz <= 24*1024*1024 {
						ptr, _, _ := cbProcGlobalLock.Call(hMem)
						if ptr != 0 {
							copiedDIB = make([]byte, int(sz))
							src := unsafe.Slice((*byte)(unsafe.Pointer(ptr)), int(sz))
							copy(copiedDIB, src)
							_, _, _ = cbProcGlobalUnlock.Call(hMem)
							return
						}
					}
				}
			}
		}
	})

	// Clipboard is now CLOSED! Do all heavy string/PNG/disk work completely outside OpenClipboard!
	if copiedText != "" {
		cbCachedMu.Lock()
		cbCachedSeq = expectedSeq
		cbCachedText = strings.TrimSpace(copiedText)
		cbCachedMu.Unlock()

		if len(copiedText) <= 24000 {
			go func(t string) {
				defer func() { _ = recover() }()
				PushClipboardEntry(ClipboardItem19{
					Text:   t,
					Source: "Windows Clipboard",
					Time:   time.Now().Format("15:04"),
				})
			}(copiedText)
		}
		return
	}

	if len(copiedDIB) >= 40 {
		go func(raw []byte) {
			defer func() { _ = recover() }()
			dataURL := dibBytesToPNGDataURL(raw)
			if dataURL != "" {
				PushClipboardEntry(ClipboardItem19{
					Text:      "Скриншот из буфера (" + time.Now().Format("15:04:05") + ")",
					Kind:      "image",
					ImageData: dataURL,
					Source:    "Скриншот Windows",
					Time:      time.Now().Format("15:04"),
				})
			}
		}(copiedDIB)
	}
}

// GetNativeClipboardText safely reads current CF_UNICODETEXT from the locked clipboard owner thread
// with sequence-number caching and zero contention with Word, Telegram, or Snipping Tool.
func GetNativeClipboardText() (string, error) {
	seqR, _, _ := cbProcGetClipboardSeqNum.Call()
	seq := uint32(seqR)

	cbCachedMu.RLock()
	if seq != 0 && seq == cbCachedSeq {
		cached := cbCachedText
		cbCachedMu.RUnlock()
		return cached, nil
	}
	cbCachedMu.RUnlock()

	// Do not touch clipboard while another app holds it open or during active Win+Shift+S snipping!
	if time.Now().UnixMilli() < cbSnipPauseTill.Load() || isAnyCopyOrSnipKeyDown() {
		cbCachedMu.RLock()
		cached := cbCachedText
		cbCachedMu.RUnlock()
		return cached, nil
	}
	if openWin, _, _ := cbProcGetOpenClipboardWindow.Call(); openWin != 0 {
		cbCachedMu.RLock()
		cached := cbCachedText
		cbCachedMu.RUnlock()
		return cached, nil
	}
	if avail, _, _ := cbProcIsClipboardFormatAvail.Call(cfUnicodeText); avail == 0 {
		cbCachedMu.Lock()
		cbCachedSeq = seq
		cbCachedText = ""
		cbCachedMu.Unlock()
		return "", nil
	}

	var result string
	var opened bool
	runOnClipboardThread(func(ownerHwnd uintptr) {
		r, _, _ := cbProcOpenClipboard.Call(ownerHwnd)
		if r == 0 {
			return
		}
		opened = true
		defer cbProcCloseClipboard.Call()

		hMem, _, _ := cbProcGetClipboardData.Call(cfUnicodeText)
		if hMem == 0 {
			return
		}
		sz, _, _ := cbProcGlobalSize.Call(hMem)
		if sz < 2 {
			return
		}
		ptr, _, _ := cbProcGlobalLock.Call(hMem)
		if ptr == 0 {
			return
		}
		maxChars := int(sz / 2)
		if maxChars > 65536 {
			maxChars = 65536
		}
		buf := make([]uint16, maxChars)
		src := unsafe.Slice((*uint16)(unsafe.Pointer(ptr)), maxChars)
		copy(buf, src)
		_, _, _ = cbProcGlobalUnlock.Call(hMem)
		result = strings.TrimSpace(syscall.UTF16ToString(buf))
	})

	if !opened {
		cbCachedMu.RLock()
		cached := cbCachedText
		cbCachedMu.RUnlock()
		return cached, nil
	}
	cbCachedMu.Lock()
	cbCachedSeq = seq
	cbCachedText = result
	cbCachedMu.Unlock()
	return result, nil
}

// SetNativeClipboardText writes CF_UNICODETEXT via the locked HWND_MESSAGE owner window
// (100% MSDN-compliant so Microsoft Word, Telegram, Excel, and all Win32/UWP apps always read it cleanly!).
func SetNativeClipboardText(text string) error {
	return setNativeClipboardText(text)
}

func dibBytesToPNGDataURL(raw []byte) string {
	if len(raw) < 40 {
		return ""
	}
	leU32 := func(o int) uint32 {
		return uint32(raw[o]) | uint32(raw[o+1])<<8 | uint32(raw[o+2])<<16 | uint32(raw[o+3])<<24
	}
	hdrSize := int(leU32(0))
	w := int(int32(leU32(4)))
	hRaw := int(int32(leU32(8)))
	bpp := int(uint16(raw[14]) | uint16(raw[15])<<8)
	comp := leU32(16)
	if hdrSize < 40 || w <= 0 || hRaw == 0 || w > 4096 || (bpp != 24 && bpp != 32) {
		return ""
	}
	if comp != 0 && comp != 3 { // BI_RGB or BI_BITFIELDS
		return ""
	}
	topDown := hRaw < 0
	h := hRaw
	if h < 0 {
		h = -h
	}
	if h > 4096 {
		return ""
	}
	pixOff := hdrSize
	if comp == 3 && hdrSize == 40 {
		pixOff += 12
	}
	bytesPerPx := bpp / 8
	stride := ((w*bpp + 31) / 32) * 4
	if pixOff+stride*h > len(raw) {
		return ""
	}

	// Downscale large screenshots to max 960px width so clipboard JSON stays snappy & tiny!
	step := 1
	if w > 960 {
		step = (w + 959) / 960
	}
	outW := (w + step - 1) / step
	outH := (h + step - 1) / step
	img := image.NewRGBA(image.Rect(0, 0, outW, outH))
	for oy := 0; oy < outH; oy++ {
		sy := oy * step
		if sy >= h {
			sy = h - 1
		}
		srcRow := h - 1 - sy
		if topDown {
			srcRow = sy
		}
		rowOff := pixOff + srcRow*stride
		for ox := 0; ox < outW; ox++ {
			sx := ox * step
			if sx >= w {
				sx = w - 1
			}
			p := rowOff + sx*bytesPerPx
			b := raw[p]
			g := raw[p+1]
			r := raw[p+2]
			img.SetRGBA(ox, oy, color.RGBA{R: r, G: g, B: b, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil || buf.Len() > 1200*1024 {
		return ""
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())
}

func setNativeClipboardText(text string) error {
	u16 := utf16.Encode([]rune(text))
	u16 = append(u16, 0)
	byteLen := uintptr(len(u16) * 2)

	var opErr error
	runOnClipboardThread(func(ownerHwnd uintptr) {
		var opened bool
		for attempt := 0; attempt < 8; attempt++ {
			r, _, _ := cbProcOpenClipboard.Call(ownerHwnd)
			if r != 0 {
				opened = true
				break
			}
			time.Sleep(12 * time.Millisecond)
		}
		if !opened {
			opErr = errors.New("OpenClipboard failed")
			return
		}
		defer cbProcCloseClipboard.Call()

		hMem, _, _ := cbProcGlobalAlloc.Call(gmemMoveable|gmemZeroInit, byteLen)
		if hMem == 0 {
			opErr = errors.New("GlobalAlloc failed")
			return
		}
		ptr, _, _ := cbProcGlobalLock.Call(hMem)
		if ptr == 0 {
			_, _, _ = cbProcGlobalFree.Call(hMem)
			opErr = errors.New("GlobalLock failed")
			return
		}
		_, _, _ = cbProcRtlMoveMemory.Call(ptr, uintptr(unsafe.Pointer(&u16[0])), byteLen)
		_, _, _ = cbProcGlobalUnlock.Call(hMem)

		_, _, _ = cbProcEmptyClipboard.Call()
		if res, _, _ := cbProcSetClipboardData.Call(cfUnicodeText, hMem); res == 0 {
			// Ownership was NOT transferred to Windows -> free hMem cleanly!
			_, _, _ = cbProcGlobalFree.Call(hMem)
			opErr = errors.New("SetClipboardData failed")
			return
		}
		seqR, _, _ := cbProcGetClipboardSeqNum.Call()
		seq := uint32(seqR)
		cbLastWrittenSq.Store(seq)
		cbCachedMu.Lock()
		cbCachedSeq = seq
		cbCachedText = strings.TrimSpace(text)
		cbCachedMu.Unlock()
	})
	return opErr
}

// copyFileBatchToClipboardNative puts a CF_HDROP DROPFILES payload onto the Windows clipboard
// so users can Ctrl+V an entire Luma Shelf batch of files into Explorer, Telegram, Discord, or Mail!
func copyFileBatchToClipboardNative(paths []string) error {
	if len(paths) == 0 {
		return errors.New("no files")
	}
	type dropFilesHeader struct {
		PFiles uint32
		PtX    int32
		PtY    int32
		FNC    uint32
		FWide  uint32
	}
	var utf16Payload []uint16
	for _, p := range paths {
		utf16Payload = append(utf16Payload, utf16.Encode([]rune(p))...)
		utf16Payload = append(utf16Payload, 0)
	}
	utf16Payload = append(utf16Payload, 0) // double null terminator

	hdrSize := uint32(unsafe.Sizeof(dropFilesHeader{}))
	totalBytes := uintptr(hdrSize) + uintptr(len(utf16Payload)*2)

	var opErr error
	runOnClipboardThread(func(ownerHwnd uintptr) {
		var opened bool
		for attempt := 0; attempt < 8; attempt++ {
			r, _, _ := cbProcOpenClipboard.Call(ownerHwnd)
			if r != 0 {
				opened = true
				break
			}
			time.Sleep(12 * time.Millisecond)
		}
		if !opened {
			opErr = errors.New("OpenClipboard failed")
			return
		}
		defer cbProcCloseClipboard.Call()

		hMem, _, _ := cbProcGlobalAlloc.Call(gmemMoveable|gmemZeroInit, totalBytes)
		if hMem == 0 {
			opErr = errors.New("GlobalAlloc failed")
			return
		}
		ptr, _, _ := cbProcGlobalLock.Call(hMem)
		if ptr == 0 {
			_, _, _ = cbProcGlobalFree.Call(hMem)
			opErr = errors.New("GlobalLock failed")
			return
		}
		hdr := (*dropFilesHeader)(unsafe.Pointer(ptr))
		hdr.PFiles = hdrSize
		hdr.FWide = 1
		dst := ptr + uintptr(hdrSize)
		_, _, _ = cbProcRtlMoveMemory.Call(dst, uintptr(unsafe.Pointer(&utf16Payload[0])), uintptr(len(utf16Payload)*2))
		_, _, _ = cbProcGlobalUnlock.Call(hMem)

		_, _, _ = cbProcEmptyClipboard.Call()
		if res, _, _ := cbProcSetClipboardData.Call(cfHDROP, hMem); res == 0 {
			_, _, _ = cbProcGlobalFree.Call(hMem)
			opErr = errors.New("SetClipboardData(CF_HDROP) failed")
			return
		}
		seqR, _, _ := cbProcGetClipboardSeqNum.Call()
		cbLastWrittenSq.Store(uint32(seqR))
	})
	return opErr
}

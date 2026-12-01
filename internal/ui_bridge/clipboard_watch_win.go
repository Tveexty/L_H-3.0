//go:build windows

package uibridge

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/png"
	"sync"
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"
)

var (
	cbUser32DLL                  = syscall.NewLazyDLL("user32.dll")
	cbProcGetClipboardSeqNum     = cbUser32DLL.NewProc("GetClipboardSequenceNumber")
	cbProcOpenClipboard          = cbUser32DLL.NewProc("OpenClipboard")
	cbProcCloseClipboard         = cbUser32DLL.NewProc("CloseClipboard")
	cbProcEmptyClipboard         = cbUser32DLL.NewProc("EmptyClipboard")
	cbProcGetClipboardData       = cbUser32DLL.NewProc("GetClipboardData")
	cbProcSetClipboardData       = cbUser32DLL.NewProc("SetClipboardData")
	cbProcIsClipboardFormatAvail = cbUser32DLL.NewProc("IsClipboardFormatAvailable")

	cbKernel32DLL        = syscall.NewLazyDLL("kernel32.dll")
	cbProcGlobalAlloc    = cbKernel32DLL.NewProc("GlobalAlloc")
	cbProcGlobalLock     = cbKernel32DLL.NewProc("GlobalLock")
	cbProcGlobalUnlock   = cbKernel32DLL.NewProc("GlobalUnlock")
	cbProcGlobalSize     = cbKernel32DLL.NewProc("GlobalSize")
	cbProcRtlMoveMemory  = cbKernel32DLL.NewProc("RtlMoveMemory")

	cbWatchOnce sync.Once
)

const (
	cfUnicodeText = 13
	cfDIB         = 8
	cfHDROP       = 15
	gmemMoveable  = 0x0002
	gmemZeroInit  = 0x0040
)

func startNativeClipboardWatcherOnce() {
	cbWatchOnce.Do(func() {
		go func() {
			defer func() { _ = recover() }()
			lastSeq, _, _ := cbProcGetClipboardSeqNum.Call()
			ticker := time.NewTicker(850 * time.Millisecond)
			defer ticker.Stop()
			for range ticker.C {
				seq, _, _ := cbProcGetClipboardSeqNum.Call()
				if seq == 0 || seq == lastSeq {
					continue
				}
				lastSeq = seq
				captureCurrentWindowsClipboard()
			}
		}()
	})
}

func captureCurrentWindowsClipboard() {
	r, _, _ := cbProcOpenClipboard.Call(0)
	if r == 0 {
		return
	}
	defer cbProcCloseClipboard.Call()

	// 1. Text / Links / HEX Colors / Code
	if avail, _, _ := cbProcIsClipboardFormatAvail.Call(cfUnicodeText); avail != 0 {
		hMem, _, _ := cbProcGetClipboardData.Call(cfUnicodeText)
		if hMem != 0 {
			ptr, _, _ := cbProcGlobalLock.Call(hMem)
			if ptr != 0 {
				sz, _, _ := cbProcGlobalSize.Call(hMem)
				maxChars := int(sz / 2)
				if maxChars > 32768 {
					maxChars = 32768
				}
				if maxChars > 0 {
					u16 := unsafe.Slice((*uint16)(unsafe.Pointer(ptr)), maxChars)
					txt := syscall.UTF16ToString(u16)
					_, _, _ = cbProcGlobalUnlock.Call(hMem)
					if len(txt) > 0 && len(txt) <= 24000 {
						PushClipboardEntry(ClipboardItem19{
							Text:   txt,
							Source: "Windows Clipboard",
							Time:   time.Now().Format("15:04"),
						})
					}
					return
				}
				_, _, _ = cbProcGlobalUnlock.Call(hMem)
			}
		}
	}

	// 2. Screenshots / Images (CF_DIB -> downscaled PNG thumbnail data URL)
	if avail, _, _ := cbProcIsClipboardFormatAvail.Call(cfDIB); avail != 0 {
		hMem, _, _ := cbProcGetClipboardData.Call(cfDIB)
		if hMem != 0 {
			ptr, _, _ := cbProcGlobalLock.Call(hMem)
			if ptr != 0 {
				sz, _, _ := cbProcGlobalSize.Call(hMem)
				if sz >= 40 && sz <= 36*1024*1024 {
					raw := unsafe.Slice((*byte)(unsafe.Pointer(ptr)), int(sz))
					dataURL := dibBytesToPNGDataURL(raw)
					_, _, _ = cbProcGlobalUnlock.Call(hMem)
					if dataURL != "" {
						PushClipboardEntry(ClipboardItem19{
							Text:      "Скриншот из буфера (" + time.Now().Format("15:04:05") + ")",
							Kind:      "image",
							ImageData: dataURL,
							Source:    "Скриншот Windows",
							Time:      time.Now().Format("15:04"),
						})
					}
					return
				}
				_, _, _ = cbProcGlobalUnlock.Call(hMem)
			}
		}
	}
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
	u16 := utf16.Encode([]rune(text + "\x00"))
	byteLen := uintptr(len(u16) * 2)
	hMem, _, _ := cbProcGlobalAlloc.Call(gmemMoveable|gmemZeroInit, byteLen)
	if hMem == 0 {
		return errors.New("GlobalAlloc failed")
	}
	ptr, _, _ := cbProcGlobalLock.Call(hMem)
	if ptr == 0 {
		return errors.New("GlobalLock failed")
	}
	_, _, _ = cbProcRtlMoveMemory.Call(ptr, uintptr(unsafe.Pointer(&u16[0])), byteLen)
	_, _, _ = cbProcGlobalUnlock.Call(hMem)

	r, _, _ := cbProcOpenClipboard.Call(0)
	if r == 0 {
		return errors.New("OpenClipboard failed")
	}
	defer cbProcCloseClipboard.Call()
	_, _, _ = cbProcEmptyClipboard.Call()
	_, _, _ = cbProcSetClipboardData.Call(cfUnicodeText, hMem)
	return nil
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

	hMem, _, _ := cbProcGlobalAlloc.Call(gmemMoveable|gmemZeroInit, totalBytes)
	if hMem == 0 {
		return errors.New("GlobalAlloc failed")
	}
	ptr, _, _ := cbProcGlobalLock.Call(hMem)
	if ptr == 0 {
		return errors.New("GlobalLock failed")
	}
	hdr := (*dropFilesHeader)(unsafe.Pointer(ptr))
	hdr.PFiles = hdrSize
	hdr.FWide = 1
	dst := ptr + uintptr(hdrSize)
	_, _, _ = cbProcRtlMoveMemory.Call(dst, uintptr(unsafe.Pointer(&utf16Payload[0])), uintptr(len(utf16Payload)*2))
	_, _, _ = cbProcGlobalUnlock.Call(hMem)

	r, _, _ := cbProcOpenClipboard.Call(0)
	if r == 0 {
		return errors.New("OpenClipboard failed")
	}
	defer cbProcCloseClipboard.Call()
	_, _, _ = cbProcEmptyClipboard.Call()
	_, _, _ = cbProcSetClipboardData.Call(cfHDROP, hMem)
	return nil
}

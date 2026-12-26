package system

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"github.com/Tveexty/L_H-3.0/products"
)

const packageLimit = 2 << 20

var (
	supportedApps  = products.Addons()
	releaseKey     = products.Publisher()
	appStoreMu     sync.Mutex
	versionPattern = regexp.MustCompile(`^(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})$`)
)

type packageHeader struct {
	Format      int
	ID, Version string
}

func olderVersion(a, b string) bool {
	left, right := strings.Split(a, "."), strings.Split(b, ".")
	for i := range left {
		l, _ := strconv.Atoi(left[i])
		r, _ := strconv.Atoi(right[i])
		if l != r {
			return l < r
		}
	}
	return false
}

// A .luma file is a P-256 signature, one line of metadata, and a complete ES module.
// Verify the entire signed region again when loading code from the user's profile.
func unpack(key *ecdsa.PublicKey, id string, data []byte) (string, []byte, error) {
	invalid := errors.New("Некорректный пакет Luma")
	app, ok := supportedApps[id]
	if !ok || len(data) <= 64 || len(data) > packageLimit {
		return "", nil, invalid
	}
	digest := sha256.Sum256(data[64:])
	if !ecdsa.Verify(key, digest[:], new(big.Int).SetBytes(data[:32]), new(big.Int).SetBytes(data[32:64])) {
		return "", nil, errors.New("Подпись приложения не прошла проверку")
	}
	line, src, ok := bytes.Cut(data[64:], []byte{'\n'})
	var h packageHeader
	if !ok || len(bytes.TrimSpace(src)) == 0 || json.Unmarshal(line, &h) != nil || h.Format != 1 ||
		h.ID != id || !versionPattern.MatchString(h.Version) || olderVersion(h.Version, app.Version) {
		return "", nil, invalid
	}
	return h.Version, src, nil
}

func appPath(id string) (string, error) {
	if _, ok := supportedApps[id]; !ok {
		return "", errors.New("Неизвестное приложение")
	}
	cfg, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(cfg, "LumaOS", "packages", id+".luma"), nil
}

func readAddon(id string) (string, []byte, error) {
	path, err := appPath(id)
	if err != nil {
		return "", nil, err
	}
	f, err := os.Open(path)
	if err != nil {
		return "", nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, packageLimit+1))
	if err != nil {
		return "", nil, err
	}
	return unpack(releaseKey, id, data)
}

type inventory struct {
	Programs  []string          `json:"programs"`
	Portable  map[string]string `json:"portable"`
	Installed map[string]string `json:"installed"`
	Missing   []string          `json:"uninstalled_ids"`
	Damaged   []string          `json:"damaged"`
	Format    int               `json:"format"`
}

func appInventory() inventory {
	result := inventory{Programs: []string{}, Portable: map[string]string{}, Installed: map[string]string{}, Missing: []string{}, Damaged: []string{}, Format: 1}
	for id, app := range supportedApps {
		if version, e := programStatus(id, true); e == nil {
			result.Portable[id] = version
		}
		if version, e := programStatus(id, false); e == nil {
			result.Installed[id] = version
			result.Programs = append(result.Programs, id)
			continue
		} else if !errors.Is(e, os.ErrNotExist) {
			result.Damaged = append(result.Damaged, id)
		}
		v, _, err := readAddon(id)
		if err == nil {
			result.Installed[id] = v
			continue
		}
		if !errors.Is(err, os.ErrNotExist) {
			result.Damaged = append(result.Damaged, id)
		}
		result.Missing = append(result.Missing, id)
		if app.Alias != "" {
			result.Missing = append(result.Missing, app.Alias)
		}
	}
	return result
}

func installAddon(id string, data []byte) error {
	version, _, err := unpack(releaseKey, id, data)
	if err != nil {
		return err
	}
	if v, _, e := readAddon(id); e == nil && olderVersion(version, v) {
		return errors.New("Уже установлена более новая версия")
	}
	path, err := appPath(id)
	if err != nil {
		return err
	}
	dir := filepath.Dir(path)
	if err = os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".install-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}

// Both the independent Store client and the shell use these session-protected routes.
func RegisterAppStoreRoutes(mux *http.ServeMux, notify func(string) bool) {
	mux.HandleFunc("GET /api/kernel/store/apps", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(appInventory())
	})
	mux.HandleFunc("GET /api/kernel/store/module/{id}", func(w http.ResponseWriter, r *http.Request) {
		v, src, err := readAddon(r.PathValue("id"))
		if err != nil || v != r.URL.Query().Get("v") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		_, _ = w.Write(src)
	})
	for _, op := range []string{"install", "install-local", "uninstall", "launch"} {
		mux.HandleFunc("POST /api/kernel/store/"+op, func(w http.ResponseWriter, r *http.Request) {
			id := r.URL.Query().Get("id")
			path, err := appPath(id)
			if err != nil {
				http.Error(w, "Приложение недоступно", 400)
				return
			}
			var data []byte
			if op == "install" {
				if r.Header.Get("Content-Type") != "application/octet-stream" {
					http.Error(w, "Ожидается пакет Luma", 415)
					return
				}
				limit := int64(packageLimit)
				if r.URL.Query().Get("format") == "exe" {
					limit = DesktopProgramLimit
				}
				data, err = io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
				if err != nil {
					http.Error(w, "Ошибка чтения пакета", 400)
					return
				}
			}
			appStoreMu.Lock()
			defer appStoreMu.Unlock()
			switch op {
			case "install":
				if r.URL.Query().Get("format") == "exe" {
					err = installProgram(id, data)
				} else {
					err = installAddon(id, data)
				}
			case "install-local":
				var bundled string
				bundled, err = bundledProgram(id)
				if err == nil {
					data, err = programData(bundled)
				}
				if err == nil {
					err = installProgram(id, data)
				}
			case "uninstall":
				err = uninstallProgram(id)
				if err == nil {
					err = os.Remove(path)
					if errors.Is(err, os.ErrNotExist) {
						err = nil
					}
				}
			case "launch":
				executable, e := programPath(id)
				if e != nil {
					err = e
					break
				}
				if _, e = os.Stat(executable); !errors.Is(e, os.ErrNotExist) {
					err = launchProgram(id)
				} else if _, _, err = readAddon(id); err == nil && !notify(id) {
					err = errors.New("Откройте рабочий стол Luma OS")
				}
			}
			if err != nil {
				if e := new(os.PathError); errors.As(err, &e) {
					http.Error(w, "Не удалось прочитать или изменить файл приложения", 500)
					return
				}
				http.Error(w, err.Error(), 400)
				return
			}
			if op != "launch" {
				notify("")
			}
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"ok":true}`)
		})
	}
}

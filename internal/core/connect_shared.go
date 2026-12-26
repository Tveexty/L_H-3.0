package core

import (
	"context"
	"net"
	"net/http"
	"net/http/httputil"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/system"
)

// The shell and Connect share one phone session. Only the owner binds the LAN
// ports. Use a private per-user socket, never expose the rest of the kernel.
func registerSharedConnect(mux *http.ServeMux, k *LumaKernel) {
	root, err := os.UserCacheDir()
	dir := filepath.Join(root, "Luma")
	path := filepath.Join(dir, "connect.sock")
	if err != nil || os.MkdirAll(dir, 0700) != nil || len(path) >= 104 {
		path = ""
	}
	handler := shareConnect(path, func() http.Handler {
		local := http.NewServeMux()
		registerOxygenConnectRoutes(local, k)
		system.RegisterConnect20Routes(local)
		return local
	})
	for _, route := range []string{"/api/kernel/mobile", "/api/kernel/mobile/", "/api/kernel/oxygen-connect/", "/api/kernel/connect2/"} {
		mux.Handle(route, handler)
	}
}

func shareConnect(path string, start func() http.Handler) http.Handler {
	if path == "" {
		return start()
	}
	var mu sync.Mutex
	var local http.Handler
	dial := func(ctx context.Context, _, _ string) (net.Conn, error) {
		d := net.Dialer{Timeout: time.Second}
		return d.DialContext(ctx, "unix", path)
	}
	proxy := &httputil.ReverseProxy{
		Transport: &http.Transport{DialContext: dial, IdleConnTimeout: 30 * time.Second},
		Rewrite: func(p *httputil.ProxyRequest) {
			p.Out.URL.Scheme = "http"
			p.Out.URL.Host = "connect.local"
			p.Out.Host = "connect.local"
			p.Out.Header.Del("Cookie")
			p.Out.Header.Del("X-Luma-Token")
		},
	}
	// Re-elect an owner on the next request if the other process exits. Never
	// replay a POST after an interrupted transfer.
	resolve := func() http.Handler {
		mu.Lock()
		defer mu.Unlock()
		if local != nil {
			return local
		}
		ln, err := net.Listen("unix", path)
		if err != nil {
			if c, e := dial(context.Background(), "", ""); e == nil {
				c.Close()
				return proxy
			}
			if st, e := os.Lstat(path); e == nil && st.Mode()&os.ModeSocket != 0 {
				_ = os.Remove(path)
				ln, err = net.Listen("unix", path)
				if err != nil {
					return proxy
				}
			}
		}
		local = start()
		if err == nil {
			srv := &http.Server{Handler: local, ReadHeaderTimeout: 5 * time.Second}
			go srv.Serve(ln)
		}
		return local
	}
	resolve()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { resolve().ServeHTTP(w, r) })
}

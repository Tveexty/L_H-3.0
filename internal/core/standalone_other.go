//go:build !windows

package core

import (
	"fmt"
	"github.com/Tveexty/L_H-3.0/products"
	"os"
)

// Linux test harness. Only the parent test process receives the startup URL.
func appWindow(_ products.Addon, _, url string) error {
	fmt.Println(url)
	var b [1]byte
	_, _ = os.Stdin.Read(b[:])
	return nil
}
func ShowAppError(err error)      { fmt.Fprintln(os.Stderr, err) }
func foregroundProcessID() uint32 { return 0 }

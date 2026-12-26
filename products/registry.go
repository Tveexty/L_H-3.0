// Package products supplies the shell's fixed list of supported application IDs.
package products

import (
	"crypto/ecdsa"
	"crypto/x509"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"strings"
)

//go:embed addons.json
var manifest []byte

//go:embed web/trust.txt
var trust string

type Addon struct{ ID, Alias, Version, Name, Exe, DesktopVersion string }

func Addons() map[string]Addon {
	var list []Addon
	if err := json.Unmarshal(manifest, &list); err != nil {
		panic(err)
	}
	out := make(map[string]Addon, len(list))
	for _, a := range list {
		out[a.ID] = a
	}
	return out
}

func Publisher() *ecdsa.PublicKey {
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(trust))
	if err != nil {
		panic(err)
	}
	key, err := x509.ParsePKIXPublicKey(raw)
	if err != nil {
		panic(err)
	}
	return key.(*ecdsa.PublicKey)
}

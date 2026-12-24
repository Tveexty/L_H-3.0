package core

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestEmbeddedBetaMatchesPublicChannel(t *testing.T) {
	raw, err := os.ReadFile("../../beta_manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	var public BetaManifestFile
	if err = json.Unmarshal(raw, &public); err != nil {
		t.Fatal(err)
	}
	build := defaultEmbeddedBetaManifest("Tveexty", "L_H-3.0")
	if len(public.Builds) < 2 || compareBetaVersion(public.Builds[0].Version, public.Builds[1].Version) <= 0 {
		t.Fatal("invalid beta order")
	}
	if build.LatestVersion != public.LatestVersion || build.BaseURL != public.BaseURL || build.ProURL != public.ProURL || build.NotesURL != public.NotesURL || !reflect.DeepEqual(build.Changelog, public.Changelog) || !reflect.DeepEqual(build.Builds[0], public.Builds[0]) {
		t.Fatal("embedded beta release differs from beta_manifest.json")
	}
	if public.Builds[0].Version != public.LatestVersion || public.Builds[0].ProURL != public.ProURL || public.Builds[0].BaseURL != public.BaseURL {
		t.Fatal("invalid latest build")
	}
	for _, b := range public.Builds[1:] {
		if compareBetaVersion(public.LatestVersion, b.Version) <= 0 || compareBetaVersion(b.Version, public.LatestVersion) >= 0 {
			t.Errorf("bad ordering for %s and %s", public.LatestVersion, b.Version)
		}
	}
}

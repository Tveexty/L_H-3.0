package system

import "testing"

func faceSample(offset int) [][]float64 {
	out := make([][]float64, 4)
	for i := range out {
		out[i] = make([]float64, 128)
		out[i][offset] = 1
		out[i][4] = float64(i) * 0.02
	}
	return out
}
func TestNeuralFace(t *testing.T) {
	enrollment := faceSample(0)
	if _, ok := neuralMatch(faceSample(0), enrollment, "strict"); !ok {
		t.Fatal("same cluster rejected")
	}
	if _, ok := neuralMatch(faceSample(1), enrollment, "standard"); ok {
		t.Fatal("different cluster accepted")
	}
	repeat := faceSample(0)
	repeat[1] = repeat[0]
	if neuralBatch(repeat) || neuralBatch(repeat[:2]) {
		t.Fatal("duplicate or incomplete samples accepted")
	}
	short := faceSample(0)
	short[3] = short[3][:100]
	if neuralBatch(short) {
		t.Fatal("invalid descriptor size")
	}
}

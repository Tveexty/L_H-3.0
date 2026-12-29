package core

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"io"
	"strings"
	"testing"
)

func zipMapForTest(t *testing.T, data []byte) map[string]string {
	t.Helper()
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatalf("invalid zip: %v", err)
	}
	out := make(map[string]string, len(zr.File))
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			t.Fatalf("open %s: %v", f.Name, err)
		}
		b, err := io.ReadAll(rc)
		_ = rc.Close()
		if err != nil {
			t.Fatalf("read %s: %v", f.Name, err)
		}
		out[f.Name] = string(b)
	}
	return out
}

func TestOfficeDOCXRoundTripAndMetadata(t *testing.T) {
	// 1x1 valid PNG
	pngBytes, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
	imgURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)

	req := OfficeExportRequest{
		Kind:        "docs",
		Format:      "docx",
		Title:       "Отчёт",
		PageSize:    "A3",
		Orientation: "landscape",
		Margins:     "narrow",
		HeaderText:  "Верхний колонтитул",
		FooterText:  "Нижний колонтитул",
		Watermark:   "ЧЕРНОВИК",
		DocHTML: `<h1>Годовой отчёт</h1>` +
			`<p><strong>Жирный</strong> и <em>курсив</em> и <ins>добавлено</ins> и <del>удалено</del> и <a href="https://example.org/luma">ссылка</a><sup data-footnote="Пояснение 1">[1]</sup></p>` +
			`<table><tr><th style="background:#185ABD">Отдел</th><th>Сумма</th></tr><tr><td>Продажи</td><td>1200</td></tr></table>` +
			`<hr data-page-break="1">` +
			`<img src="` + imgURI + `"/>`,
		DocComments: []OfficeDocComment{{
			ID: "c1", Author: "Анна", Text: "Проверить итог", Resolved: true,
			Replies: []OfficeDocCommentReply{{ID: "r1", Author: "Игорь", Text: "Проверено"}},
		}},
	}

	resp := ExportOfficeDocument(req)
	if !resp.OK {
		t.Fatalf("DOCX export failed: %s", resp.Error)
	}
	raw, err := base64.StdEncoding.DecodeString(resp.Base64Data)
	if err != nil {
		t.Fatalf("decode base64: %v", err)
	}
	files := zipMapForTest(t, raw)

	docXML := files["word/document.xml"]
	for _, want := range []string{
		`w:styleId="Heading1"`,
		`<w:b/>`,
		`<w:i/>`,
		`<w:ins `,
		`<w:del `,
		`<w:delText `,
		`<w:hyperlink `,
		`<w:footnoteReference w:id="1"/>`,
		`<w:tbl>`,
		`<w:shd w:val="clear" w:fill="185ABD"/>`,
		`<w:br w:type="page"/>`,
		`<w:drawing>`,
		`w:orient="landscape"`,
		`w:w="23811" w:h="16838"`,
		`w:headerReference`,
		`w:footerReference`,
		`w:commentRangeStart`,
	} {
		// Note: Heading1 appears in styles.xml, document.xml uses w:pStyle w:val="Heading1"
		if want == `w:styleId="Heading1"` {
			if !strings.Contains(docXML, `w:pStyle w:val="Heading1"`) {
				t.Fatalf("missing Heading1 paragraph style in document.xml")
			}
			continue
		}
		if !strings.Contains(docXML, want) {
			t.Fatalf("document.xml missing %q", want)
		}
	}
	if !strings.Contains(files["word/footnotes.xml"], "Пояснение 1") {
		t.Fatalf("footnotes.xml missing footnote text: %s", files["word/footnotes.xml"])
	}
	if !strings.Contains(files["word/_rels/document.xml.rels"], "https://example.org/luma") {
		t.Fatalf("document.xml.rels missing hyperlink target")
	}
	if _, ok := files["word/media/image1.png"]; !ok {
		t.Fatalf("missing embedded PNG in word/media/image1.png")
	}
	if !strings.Contains(files["word/header1.xml"], "Верхний колонтитул") || !strings.Contains(files["word/header1.xml"], "ЧЕРНОВИК") {
		t.Fatalf("header1.xml missing header or watermark: %s", files["word/header1.xml"])
	}
	if !strings.Contains(files["word/footer1.xml"], "Нижний колонтитул") {
		t.Fatalf("footer1.xml missing footer")
	}
	if !strings.Contains(files["word/comments.xml"], "Проверить итог") || !strings.Contains(files["word/comments.xml"], "Проверено") {
		t.Fatalf("comments.xml missing comment or reply: %s", files["word/comments.xml"])
	}

	parsedHTML, _, err := parseDOCXBytes(raw)
	if err != nil {
		t.Fatalf("parseDOCXBytes failed: %v", err)
	}
	if !strings.Contains(parsedHTML, "Годовой отчёт") || !strings.Contains(parsedHTML, "Продажи") {
		t.Fatalf("round-trip DOCX lost text: %s", parsedHTML)
	}
}

func TestOfficeXLSXRoundTripNumbersFormulasCharts(t *testing.T) {
	sheets := []OfficeSheet{{
		Name:     "Продажи",
		TabColor: "#107C41",
		Rows:     20,
		Cols:     8,
		Merges:   []string{"A1:A1"},
		Cells: map[string]string{
			"A1": "Месяц",
			"B1": "План",
			"C1": "Факт",
			"A2": "Янв",
			"B2": "0",
			"C2": "0.5",
			"A3": "00123",
			"B3": "10",
			"C3": "20",
			"B4": "=СУММ(B2:B3)",
			"C4": "=ЕСЛИ(C3>B3;\"Да\";\"Нет\")",
		},
		Styles: map[string]CellMeta{
			"A1": {Bold: true, Bg: "#217346", Color: "#FFFFFF", Border: "all"},
			"B2": {Format: "currency", Note: "Проверка нуля"},
			"A3": {Format: "text"},
			"C3": {ValidationList: []string{"Да", "Нет"}},
		},
		ColWidths:    map[int]int{0: 210, 1: 120, 2: 150},
		RowHeights:   map[int]int{0: 44, 2: 60},
		FreezeRows:   1,
		FreezeCols:   1,
		DefinedNames: map[string]string{"Ставка": "0.2"},
		RowGroups:    []OfficeRowGroup{{Start: 1, End: 2, Collapsed: false}},
		Charts: []OfficeExcelChart{{
			ID: "ch1", Type: "line", Title: "Динамика", LabelCol: 0, ValueCol: 1, SeriesCols: []int{1, 2}, StartRow: 2, EndRow: 3,
		}},
	}}

	raw, err := buildXLSXBytes(sheets)
	if err != nil {
		t.Fatalf("buildXLSXBytes failed: %v", err)
	}
	files := zipMapForTest(t, raw)

	shXML := files["xl/worksheets/sheet1.xml"]
	if !strings.Contains(shXML, `<tabColor rgb="FF107C41"/>`) {
		t.Fatalf("missing tabColor in sheet1.xml: %s", shXML)
	}
	if !strings.Contains(shXML, `<dataValidations count="1">`) || !strings.Contains(shXML, `sqref="C3"`) {
		t.Fatalf("missing dataValidations in sheet1.xml: %s", shXML)
	}
	if !strings.Contains(shXML, `<v>0</v>`) || !strings.Contains(shXML, `<v>0.5</v>`) {
		t.Fatalf("0 and 0.5 must export as numeric <v> elements: %s", shXML)
	}
	if !strings.Contains(shXML, `t="inlineStr"><is><t xml:space="preserve">00123</t>`) {
		t.Fatalf("leading-zero string 00123 should remain inlineStr: %s", shXML)
	}
	if !strings.Contains(shXML, `<f>SUM(B2:B3)</f>`) {
		t.Fatalf("expected RU SUM formula translated to EN: %s", shXML)
	}
	if !strings.Contains(shXML, `<f>IF(C3&gt;B3,&#34;Да&#34;,&#34;Нет&#34;)</f>`) && !strings.Contains(shXML, `<f>IF(C3&gt;B3,&quot;Да&quot;,&quot;Нет&quot;)</f>`) {
		t.Fatalf("expected RU IF formula translated to EN: %s", shXML)
	}
	if !strings.Contains(shXML, `state="frozen"`) || !strings.Contains(shXML, `outlineLevel="1"`) {
		t.Fatalf("expected freeze pane and row outlineLevel: %s", shXML)
	}
	if !strings.Contains(files["xl/workbook.xml"], `name="Ставка"`) {
		t.Fatalf("missing definedName in workbook.xml")
	}
	if _, ok := files["xl/styles.xml"]; !ok {
		t.Fatalf("missing xl/styles.xml")
	}
	if !strings.Contains(files["xl/comments1.xml"], "Проверка нуля") {
		t.Fatalf("missing cell comment in comments1.xml")
	}
	chartXML := files["xl/charts/chart1.xml"]
	if !strings.Contains(chartXML, "<c:lineChart>") || strings.Count(chartXML, "<c:ser>") != 2 {
		t.Fatalf("expected 2-series lineChart in chart1.xml: %s", chartXML)
	}

	parsed, _, err := parseXLSXBytes(raw)
	if err != nil {
		t.Fatalf("parseXLSXBytes failed: %v", err)
	}
	if len(parsed) != 1 || parsed[0].Cells["B2"] != "0" || parsed[0].Cells["C2"] != "0.5" {
		t.Fatalf("XLSX round-trip numeric mismatch: %+v", parsed)
	}
	if parsed[0].FreezeRows != 1 || parsed[0].FreezeCols != 1 || parsed[0].DefinedNames["Ставка"] != "0.2" {
		t.Fatalf("XLSX round-trip metadata mismatch: freeze=%d,%d names=%v", parsed[0].FreezeRows, parsed[0].FreezeCols, parsed[0].DefinedNames)
	}
	if !strings.Contains(shXML, `customWidth="1"`) || !strings.Contains(shXML, `customHeight="1"`) || !strings.Contains(shXML, `ht="`) {
		t.Fatalf("missing col width or row height attrs in sheet1.xml: %s", shXML)
	}
	if parsed[0].TabColor != "#107C41" || len(parsed[0].Merges) != 1 || parsed[0].Styles["B2"].Note != "Проверка нуля" || len(parsed[0].Charts) != 1 || parsed[0].Charts[0].Type != "line" {
		t.Fatalf("XLSX round-trip rich metadata mismatch: tab=%q merges=%v note=%q charts=%+v", parsed[0].TabColor, parsed[0].Merges, parsed[0].Styles["B2"].Note, parsed[0].Charts)
	}
	absDiff := func(a, b int) int {
		if a > b {
			return a - b
		}
		return b - a
	}
	if absDiff(parsed[0].ColWidths[0], 210) > 2 || absDiff(parsed[0].ColWidths[2], 150) > 2 {
		t.Fatalf("XLSX round-trip ColWidths mismatch: %+v", parsed[0].ColWidths)
	}
	if absDiff(parsed[0].RowHeights[0], 44) > 2 || absDiff(parsed[0].RowHeights[2], 60) > 2 {
		t.Fatalf("XLSX round-trip RowHeights mismatch: %+v", parsed[0].RowHeights)
	}
}

func TestOfficePPTXRoundTripShapesChartsNotes(t *testing.T) {
	slides := []OfficeSlide{{
		ID:             "s1",
		Title:          "Обзор",
		Background:     "#1E293B",
		Transition:     "push",
		AutoAdvanceSec: 2.5,
		Notes:          "Важные заметки докладчика",
		Elements: []OfficeSlideElement{
			{ID: "e1", Type: "shape", Shape: "star", X: 10, Y: 10, W: 20, H: 20, Rotate: 30, Opacity: 0.8, BgColor: "#F59E0B", BorderColor: "#FFFFFF", Text: "Звезда"},
			{ID: "e2", Type: "shape", Shape: "callout", X: 35, Y: 15, W: 25, H: 20, BgColor: "#2563EB", Text: "Выноска"},
			{ID: "e3", Type: "table", X: 10, Y: 45, W: 40, H: 35, BgColor: "#B7472A", Rows: [][]string{{"A", "B"}, {"1", "2"}}},
			{ID: "e4", Type: "chart", ChartType: "pie", ChartTitle: "Доли", X: 55, Y: 40, W: 38, H: 45, ChartData: []OfficeSlideChartPoint{{Label: "X", Value: 40}, {Label: "Y", Value: 60}}},
		},
	}}

	raw, err := buildPPTXBytesFromReq(OfficeExportRequest{
		Title:  "Тест",
		Slides: slides,
		SlideMaster: &OfficeSlideMaster{
			FooterText:       "Luma Ecosystem",
			ShowSlideNumbers: true,
		},
	})
	if err != nil {
		t.Fatalf("buildPPTXBytesFromReq failed: %v", err)
	}
	files := zipMapForTest(t, raw)

	sXML := files["ppt/slides/slide1.xml"]
	for _, want := range []string{
		`prst="star5"`,
		`prst="wedgeRoundRectCallout"`,
		`rot="1800000"`,
		`advTm="2500"`,
		`<p:push`,
		`<a:tbl>`,
		`Luma Ecosystem`,
		`1 / 1`,
		`ppt/charts/chart1.xml`,
	} {
		if want == `ppt/charts/chart1.xml` {
			if _, ok := files[want]; !ok {
				t.Fatalf("missing %s", want)
			}
			continue
		}
		if !strings.Contains(sXML, want) {
			t.Fatalf("slide1.xml missing %q", want)
		}
	}
	if !strings.Contains(files["ppt/notesSlides/notesSlide1.xml"], "Важные заметки докладчика") {
		t.Fatalf("notesSlide1.xml missing notes")
	}

	parsed, _, err := parsePPTXBytes(raw)
	if err != nil {
		t.Fatalf("parsePPTXBytes failed: %v", err)
	}
	if len(parsed) != 1 || !strings.Contains(parsed[0].Notes, "Важные заметки докладчика") {
		t.Fatalf("PPTX round-trip mismatch: %+v", parsed)
	}
}

func TestOfficeCSVWindows1251Decode(t *testing.T) {
	// "Привет;Мир\nТовар;Цена" encoded in Windows-1251
	cp1251 := []byte{
		0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2, ';', 0xCC, 0xE8, 0xF0, '\n',
		0xD2, 0xEE, 0xE2, 0xE0, 0xF0, ';', 0xD6, 0xE5, 0xED, 0xE0,
	}
	resp := ImportOfficeDocument("report.csv", cp1251)
	if !resp.OK || len(resp.Sheets) != 1 {
		t.Fatalf("CSV import failed: %+v", resp)
	}
	cells := resp.Sheets[0].Cells
	if cells["A1"] != "Привет" || cells["B1"] != "Мир" || cells["A2"] != "Товар" || cells["B2"] != "Цена" {
		t.Fatalf("unexpected CP1251 decode result: %+v", cells)
	}
}

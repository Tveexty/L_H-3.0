package core

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/csv"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"math"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// ==================== LUMA OS 1.5.1 (CARBON) NATIVE ZERO-DEP OFFICE ENGINE ====================
// Full bidirectional OOXML (.pptx, .docx, .xlsx) + ODF (.odp, .odt, .ods) + CSV/TSV/MD/HTML/RTF/TXT/JSON
// Built purely with Go stdlib archive/zip + encoding/xml — zero external dependencies, 100% offline!

type OfficeSlideChartPoint struct {
	Label string  `json:"label"`
	Value float64 `json:"value"`
}

type OfficeSlideElement struct {
	ID            string                  `json:"id"`
	Type          string                  `json:"type"` // text | image | shape | table | chart
	X             float64                 `json:"x"`    // percentage 0..100
	Y             float64                 `json:"y"`
	W             float64                 `json:"w"`
	H             float64                 `json:"h"`
	Text          string                  `json:"text,omitempty"`
	FontSize      int                     `json:"fontSize,omitempty"`
	Bold          bool                    `json:"bold,omitempty"`
	Italic        bool                    `json:"italic,omitempty"`
	Align         string                  `json:"align,omitempty"` // left | center | right
	Color         string                  `json:"color,omitempty"`
	BgColor       string                  `json:"bgColor,omitempty"`
	BorderColor   string                  `json:"borderColor,omitempty"`
	BorderWidth   float64                 `json:"borderWidth,omitempty"`
	Opacity       float64                 `json:"opacity,omitempty"`
	Rotate        float64                 `json:"rotate,omitempty"`
	ImageSrc      string                  `json:"imageSrc,omitempty"`
	Shape         string                  `json:"shape,omitempty"`
	Rows          [][]string              `json:"rows,omitempty"`
	ChartType     string                  `json:"chartType,omitempty"`
	ChartTitle    string                  `json:"chartTitle,omitempty"`
	ChartData     []OfficeSlideChartPoint `json:"chartData,omitempty"`
	SmartArtItems []string                `json:"smartArtItems,omitempty"`
	GroupID       string                  `json:"groupId,omitempty"`
}

type OfficeSlide struct {
	ID                 string               `json:"id"`
	Title              string               `json:"title"`
	Background         string               `json:"background"`
	Transition         string               `json:"transition"` // fade | slide | zoom | push | wipe | none
	TransitionDuration float64              `json:"transitionDuration,omitempty"`
	AutoAdvanceSec     float64              `json:"autoAdvanceSec,omitempty"`
	Notes              string               `json:"notes"`
	Elements           []OfficeSlideElement `json:"elements"`
}

type OfficeExcelChart struct {
	ID         string `json:"id"`
	Type       string `json:"type"` // bar | hbar | line | area | pie | donut | scatter | combo | histogram | radar
	Title      string `json:"title"`
	LabelCol   int    `json:"labelCol"`
	ValueCol   int    `json:"valueCol"`
	SeriesCols []int  `json:"seriesCols,omitempty"`
	StartRow   int    `json:"startRow"`
	EndRow     int    `json:"endRow"`
	ShowLegend bool   `json:"showLegend,omitempty"`
	ShowLabels bool   `json:"showLabels,omitempty"`
}

type OfficeRowGroup struct {
	Start     int  `json:"start"`
	End       int  `json:"end"`
	Collapsed bool `json:"collapsed"`
}

type OfficeSheet struct {
	Name           string              `json:"name"`
	Cells          map[string]string   `json:"cells"`            // "A1" -> raw value or "=SUM(A1:A5)"
	Styles         map[string]CellMeta `json:"styles,omitempty"` // optional cell styling
	Rows           int                 `json:"rows"`
	Cols           int                 `json:"cols"`
	Charts         []OfficeExcelChart  `json:"charts,omitempty"`
	ColWidths      map[int]int         `json:"col_widths,omitempty"`
	RowHeights     map[int]int         `json:"row_heights,omitempty"`
	FreezeHeader   bool                `json:"freeze_header,omitempty"`
	FreezeFirstCol bool                `json:"freeze_first_col,omitempty"`
	FreezeRows     int                 `json:"freeze_rows,omitempty"`
	FreezeCols     int                 `json:"freeze_cols,omitempty"`
	DefinedNames   map[string]string   `json:"defined_names,omitempty"`
	Merges         []string            `json:"merges,omitempty"`
	RowGroups      []OfficeRowGroup    `json:"row_groups,omitempty"`
	TabColor       string              `json:"tab_color,omitempty"`
}

type OfficeSlideMaster struct {
	Background       string `json:"background,omitempty"`
	FontFamily       string `json:"fontFamily,omitempty"`
	FooterText       string `json:"footerText,omitempty"`
	ShowSlideNumbers bool   `json:"showSlideNumbers,omitempty"`
}

type CellMeta struct {
	Bold           bool     `json:"bold,omitempty"`
	Italic         bool     `json:"italic,omitempty"`
	Underline      bool     `json:"underline,omitempty"`
	Strike         bool     `json:"strike,omitempty"`
	FontFamily     string   `json:"fontFamily,omitempty"`
	FontSize       int      `json:"fontSize,omitempty"`
	Align          string   `json:"align,omitempty"`
	Bg             string   `json:"bg,omitempty"`
	Color          string   `json:"color,omitempty"`
	Border         string   `json:"border,omitempty"` // none | all | thin | thick | bottom | outer
	Format         string   `json:"format,omitempty"` // general | text | number | currency | usd | eur | percent | date
	Wrap           bool     `json:"wrap,omitempty"`
	Note           string   `json:"note,omitempty"`
	ValidationList []string `json:"validationList,omitempty"`
}

type OfficeDocCommentReply struct {
	ID     string `json:"id"`
	Author string `json:"author"`
	Text   string `json:"text"`
	Time   string `json:"time"`
}

type OfficeDocComment struct {
	ID       string                  `json:"id"`
	Author   string                  `json:"author"`
	Quote    string                  `json:"quote,omitempty"`
	Text     string                  `json:"text"`
	Time     string                  `json:"time"`
	Resolved bool                    `json:"resolved,omitempty"`
	Replies  []OfficeDocCommentReply `json:"replies,omitempty"`
}

type OfficeImportResponse struct {
	OK          bool          `json:"ok"`
	Kind        string        `json:"kind"` // docs | sheets | slides
	FileName    string        `json:"file_name"`
	Ext         string        `json:"ext"`
	Title       string        `json:"title"`
	DocHTML     string        `json:"doc_html,omitempty"`
	DocMarkdown string        `json:"doc_markdown,omitempty"`
	Sheets      []OfficeSheet `json:"sheets,omitempty"`
	Slides      []OfficeSlide `json:"slides,omitempty"`
	Warnings    []string      `json:"warnings,omitempty"`
	Error       string        `json:"error,omitempty"`
}

type OfficeExportRequest struct {
	Kind        string             `json:"kind"`   // docs | sheets | slides
	Format      string             `json:"format"` // pptx | docx | xlsx | html | md | csv | tsv | rtf | txt | json
	FileName    string             `json:"file_name"`
	Title       string             `json:"title"`
	DocHTML     string             `json:"doc_html,omitempty"`
	DocText     string             `json:"doc_text,omitempty"`
	Sheets      []OfficeSheet      `json:"sheets,omitempty"`
	Slides      []OfficeSlide      `json:"slides,omitempty"`
	SaveToDisk  string             `json:"save_to_disk,omitempty"`
	PageSize    string             `json:"page_size,omitempty"`
	Orientation string             `json:"orientation,omitempty"`
	Margins     string             `json:"margins,omitempty"`
	HeaderText  string             `json:"header_text,omitempty"`
	FooterText  string             `json:"footer_text,omitempty"`
	Watermark   string             `json:"watermark,omitempty"`
	DocComments []OfficeDocComment `json:"doc_comments,omitempty"`
	Footnotes   []string           `json:"footnotes,omitempty"`
	SlideMaster *OfficeSlideMaster `json:"slide_master,omitempty"`
}

type OfficeExportResponse struct {
	OK         bool   `json:"ok"`
	FileName   string `json:"file_name"`
	MimeType   string `json:"mime_type"`
	Base64Data string `json:"base64_data"`
	SizeBytes  int    `json:"size_bytes"`
	SavedPath  string `json:"saved_path,omitempty"`
	Error      string `json:"error,omitempty"`
}

// ==================== ENTRYPOINT: IMPORT ANY OFFICE FILE ====================

func ImportOfficeDocument(filename string, raw []byte) OfficeImportResponse {
	if len(raw) == 0 {
		return OfficeImportResponse{OK: false, Error: "Пустой файл"}
	}
	base := filepath.Base(strings.TrimSpace(filename))
	if base == "" {
		base = "document"
	}
	ext := strings.ToLower(filepath.Ext(base))
	title := strings.TrimSuffix(base, filepath.Ext(base))

	// Auto-detect ZIP-based OOXML/ODF even if extension is missing or mislabeled
	isZip := len(raw) >= 4 && raw[0] == 'P' && raw[1] == 'K' && (raw[2] == 3 || raw[2] == 5)
	if isZip && (ext == "" || ext == ".zip") {
		if zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw))); err == nil {
			for _, f := range zr.File {
				ln := strings.ToLower(f.Name)
				if strings.HasPrefix(ln, "ppt/") {
					ext = ".pptx"
					break
				}
				if strings.HasPrefix(ln, "word/") {
					ext = ".docx"
					break
				}
				if strings.HasPrefix(ln, "xl/") {
					ext = ".xlsx"
					break
				}
			}
		}
	}

	switch ext {
	case ".pptx", ".ppsx", ".potx", ".pptm":
		slides, warns, err := parsePPTXBytes(raw)
		if err != nil {
			return OfficeImportResponse{OK: false, Error: "Не удалось разобрать PPTX: " + err.Error()}
		}
		return OfficeImportResponse{
			OK: true, Kind: "slides", FileName: base, Ext: ext, Title: title,
			Slides: slides, Warnings: warns,
		}
	case ".odp":
		slides, err := parseODPBytes(raw)
		if err != nil {
			return OfficeImportResponse{OK: false, Error: "Не удалось разобрать ODP: " + err.Error()}
		}
		return OfficeImportResponse{
			OK: true, Kind: "slides", FileName: base, Ext: ext, Title: title,
			Slides: slides,
		}
	case ".docx", ".docm", ".dotx":
		htmlOut, warns, err := parseDOCXBytes(raw)
		if err != nil {
			return OfficeImportResponse{OK: false, Error: "Не удалось разобрать DOCX: " + err.Error()}
		}
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: htmlOut, Warnings: warns,
		}
	case ".odt":
		htmlOut, err := parseODTBytes(raw)
		if err != nil {
			return OfficeImportResponse{OK: false, Error: "Не удалось разобрать ODT: " + err.Error()}
		}
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: htmlOut,
		}
	case ".xlsx", ".xlsm", ".xltx":
		sheets, warns, err := parseXLSXBytes(raw)
		if err != nil {
			return OfficeImportResponse{OK: false, Error: "Не удалось разобрать XLSX: " + err.Error()}
		}
		return OfficeImportResponse{
			OK: true, Kind: "sheets", FileName: base, Ext: ext, Title: title,
			Sheets: sheets, Warnings: warns,
		}
	case ".ods":
		sheets, err := parseODSBytes(raw)
		if err != nil {
			return OfficeImportResponse{OK: false, Error: "Не удалось разобрать ODS: " + err.Error()}
		}
		return OfficeImportResponse{
			OK: true, Kind: "sheets", FileName: base, Ext: ext, Title: title,
			Sheets: sheets,
		}
	case ".csv", ".tsv":
		delim := ','
		if ext == ".tsv" {
			delim = '\t'
		}
		sheet := parseDelimitedSheet(title, raw, delim)
		return OfficeImportResponse{
			OK: true, Kind: "sheets", FileName: base, Ext: ext, Title: title,
			Sheets: []OfficeSheet{sheet},
		}
	case ".rtf":
		txt := stripRTFToText(string(raw))
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: plainTextToHTML(txt),
		}
	case ".md", ".markdown":
		md := string(raw)
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: markdownToSimpleHTML(md), DocMarkdown: md,
		}
	case ".html", ".htm":
		body := extractHTMLBody(string(raw))
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: body,
		}
	case ".json":
		// Support Luma Office native JSON bundle (slides, sheets, or docs)
		var probe struct {
			Kind    string        `json:"kind"`
			Title   string        `json:"title"`
			DocHTML string        `json:"doc_html"`
			Slides  []OfficeSlide `json:"slides"`
			Sheets  []OfficeSheet `json:"sheets"`
		}
		if json.Unmarshal(raw, &probe) == nil {
			if len(probe.Slides) > 0 {
				return OfficeImportResponse{OK: true, Kind: "slides", FileName: base, Ext: ext, Title: nonEmpty(probe.Title, title), Slides: probe.Slides}
			}
			if len(probe.Sheets) > 0 {
				return OfficeImportResponse{OK: true, Kind: "sheets", FileName: base, Ext: ext, Title: nonEmpty(probe.Title, title), Sheets: probe.Sheets}
			}
			if probe.DocHTML != "" {
				return OfficeImportResponse{OK: true, Kind: "docs", FileName: base, Ext: ext, Title: nonEmpty(probe.Title, title), DocHTML: probe.DocHTML}
			}
		}
		// Array of objects -> Spreadsheet
		var rows []map[string]interface{}
		if json.Unmarshal(raw, &rows) == nil && len(rows) > 0 {
			sheet := jsonObjectsToSheet(title, rows)
			return OfficeImportResponse{OK: true, Kind: "sheets", FileName: base, Ext: ext, Title: title, Sheets: []OfficeSheet{sheet}}
		}
		// Fallback: formatted JSON in Docs
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: "<pre>" + html.EscapeString(string(raw)) + "</pre>",
		}
	case ".ppt", ".doc", ".xls":
		// Legacy binary OLE2 fallback: salvage readable UTF-16LE/UTF-8 text cleanly without error!
		txt := extractReadableStrings(raw)
		if ext == ".ppt" {
			slides := textToFallbackSlides(title, txt)
			return OfficeImportResponse{
				OK: true, Kind: "slides", FileName: base, Ext: ext, Title: title,
				Slides:   slides,
				Warnings: []string{"Старый бинарный формат .ppt: извлечён текст слайдов (для полного макета пересохраните в .pptx)"},
			}
		}
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML:  plainTextToHTML(txt),
			Warnings: []string{"Старый бинарный формат " + ext + ": текст восстановлен автоматически"},
		}
	default:
		// Plain text / code / logs
		return OfficeImportResponse{
			OK: true, Kind: "docs", FileName: base, Ext: ext, Title: title,
			DocHTML: plainTextToHTML(string(raw)),
		}
	}
}

// ==================== PPTX PARSER (REAL POWERPOINT OPEN WITH IMAGES, SHAPES, TABLES, NOTES) ====================

var slideNumRe = regexp.MustCompile(`slide(\d+)\.xml$`)

func readZipFileMap(raw []byte) (map[string][]byte, error) {
	zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, err
	}
	files := make(map[string][]byte, len(zr.File))
	for _, f := range zr.File {
		if f.FileInfo().IsDir() || f.UncompressedSize64 > 25*1024*1024 {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			continue
		}
		data, err := io.ReadAll(io.LimitReader(rc, 25*1024*1024))
		_ = rc.Close()
		if err == nil {
			norm := strings.TrimPrefix(strings.ReplaceAll(f.Name, "\\", "/"), "/")
			files[norm] = data
		}
	}
	return files, nil
}

func guessImageMime(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	case ".webp":
		return "image/webp"
	case ".svg":
		return "image/svg+xml"
	case ".bmp":
		return "image/bmp"
	default:
		return "image/png"
	}
}

func parseRelsXML(data []byte) map[string]string {
	rels := map[string]string{}
	if len(data) == 0 {
		return rels
	}
	dec := xml.NewDecoder(bytes.NewReader(data))
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		if se, ok := tok.(xml.StartElement); ok && se.Name.Local == "Relationship" {
			var id, target string
			for _, a := range se.Attr {
				switch a.Name.Local {
				case "Id":
					id = a.Value
				case "Target":
					target = a.Value
				}
			}
			if id != "" && target != "" {
				rels[id] = target
			}
		}
	}
	return rels
}

func resolveRelTarget(baseXMLPath, target string) string {
	if strings.HasPrefix(target, "/") {
		return strings.TrimPrefix(target, "/")
	}
	dir := path.Dir(baseXMLPath)
	return strings.TrimPrefix(path.Clean(path.Join(dir, target)), "/")
}

func parsePPTXBytes(raw []byte) ([]OfficeSlide, []string, error) {
	files, err := readZipFileMap(raw)
	if err != nil {
		return nil, nil, err
	}

	// Determine slide size in EMUs (default 16:9 widescreen 12192000 x 6858000, or 4:3 9144000 x 6858000)
	slideW := 12192000.0
	slideH := 6858000.0
	orderedSlides := []string{}

	if presXML, ok := files["ppt/presentation.xml"]; ok {
		presRels := parseRelsXML(files["ppt/_rels/presentation.xml.rels"])
		dec := xml.NewDecoder(bytes.NewReader(presXML))
		for {
			tok, err := dec.Token()
			if err != nil {
				break
			}
			if se, ok := tok.(xml.StartElement); ok {
				switch se.Name.Local {
				case "sldSz":
					for _, a := range se.Attr {
						if a.Name.Local == "cx" {
							if v, e := strconv.ParseFloat(a.Value, 64); e == nil && v > 0 {
								slideW = v
							}
						}
						if a.Name.Local == "cy" {
							if v, e := strconv.ParseFloat(a.Value, 64); e == nil && v > 0 {
								slideH = v
							}
						}
					}
				case "sldId":
					for _, a := range se.Attr {
						if a.Name.Local == "id" && (a.Name.Space != "" || strings.HasPrefix(a.Value, "rId")) {
							if target, ok2 := presRels[a.Value]; ok2 {
								resolved := resolveRelTarget("ppt/presentation.xml", target)
								if _, exists := files[resolved]; exists {
									orderedSlides = append(orderedSlides, resolved)
								}
							}
						}
					}
				}
			}
		}
	}

	// Fallback slide discovery by numeric index if presentation.xml lacked sldId links
	if len(orderedSlides) == 0 {
		type numbered struct {
			n int
			p string
		}
		var list []numbered
		for k := range files {
			if strings.HasPrefix(k, "ppt/slides/slide") && strings.HasSuffix(k, ".xml") {
				m := slideNumRe.FindStringSubmatch(k)
				n := 9999
				if len(m) == 2 {
					n, _ = strconv.Atoi(m[1])
				}
				list = append(list, numbered{n: n, p: k})
			}
		}
		sort.Slice(list, func(i, j int) bool { return list[i].n < list[j].n })
		for _, it := range list {
			orderedSlides = append(orderedSlides, it.p)
		}
	}

	if len(orderedSlides) == 0 {
		return nil, nil, errors.New("в презентации не найдены слайды (ppt/slides/slide*.xml)")
	}

	var slides []OfficeSlide
	var warnings []string

	for idx, spath := range orderedSlides {
		data := files[spath]
		baseName := path.Base(spath)
		relsPath := path.Join(path.Dir(spath), "_rels", baseName+".rels")
		rels := parseRelsXML(files[relsPath])

		slide := OfficeSlide{
			ID:         fmt.Sprintf("sl_%d_%d", idx+1, time.Now().UnixNano()%100000),
			Title:      fmt.Sprintf("Слайд %d", idx+1),
			Background: "#0f172a",
			Transition: "fade",
			Elements:   []OfficeSlideElement{},
		}

		// Parse slide XML elements cleanly via token stream
		elements, bgColor, foundTitle := parseSlideXML(data, spath, rels, files, slideW, slideH)
		if bgColor != "" {
			slide.Background = bgColor
		}
		if foundTitle != "" {
			slide.Title = truncateUTF8(foundTitle, 64)
		}
		slide.Elements = elements

		// Speaker notes (ppt/notesSlides/notesSlideN.xml via relationship)
		for _, target := range rels {
			if strings.Contains(strings.ToLower(target), "notesslide") {
				npath := resolveRelTarget(spath, target)
				if ndata, ok := files[npath]; ok {
					slide.Notes = extractAllDrawingText(ndata)
				}
				break
			}
		}

		slides = append(slides, slide)
	}

	return slides, warnings, nil
}

func parseSlideXML(data []byte, spath string, rels map[string]string, files map[string][]byte, slideW, slideH float64) ([]OfficeSlideElement, string, string) {
	var elements []OfficeSlideElement
	var bgColor string
	var firstTitle string

	dec := xml.NewDecoder(bytes.NewReader(data))
	var stack []string

	inBg := false
	inSp := false
	inPic := false
	inTbl := false
	inPara := false
	inText := false

	var curX, curY, curW, curH float64
	var curPhType string
	var curParagraphs []string
	var curParaBuf strings.Builder
	var curFontSize int
	var curBold, curItalic bool
	var curAlign string
	var curTextColor string
	var curFillColor string
	var curImgRid string
	var curTableRows [][]string
	var curRow []string
	var curCellBuf strings.Builder
	elemSeq := 0

	resetBox := func() {
		curX, curY, curW, curH = 8, 12, 84, 24
		curPhType = ""
		curParagraphs = nil
		curParaBuf.Reset()
		curFontSize = 0
		curBold = false
		curItalic = false
		curAlign = "left"
		curTextColor = ""
		curFillColor = ""
		curImgRid = ""
		curTableRows = nil
		curRow = nil
		curCellBuf.Reset()
	}

	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			name := t.Name.Local
			stack = append(stack, name)
			switch name {
			case "bg":
				inBg = true
			case "sp":
				if !inSp && !inPic && !inTbl {
					inSp = true
					resetBox()
				}
			case "pic":
				if !inPic {
					inPic = true
					resetBox()
				}
			case "tbl":
				if !inTbl {
					inTbl = true
					curTableRows = nil
				}
			case "tr":
				if inTbl {
					curRow = []string{}
				}
			case "tc":
				if inTbl {
					curCellBuf.Reset()
				}
			case "ph":
				if inSp {
					for _, a := range t.Attr {
						if a.Name.Local == "type" {
							curPhType = a.Value
						}
					}
				}
			case "off":
				if inSp || inPic || inTbl {
					for _, a := range t.Attr {
						if a.Name.Local == "x" {
							if v, e := strconv.ParseFloat(a.Value, 64); e == nil {
								curX = clampPct(v / slideW * 100.0)
							}
						}
						if a.Name.Local == "y" {
							if v, e := strconv.ParseFloat(a.Value, 64); e == nil {
								curY = clampPct(v / slideH * 100.0)
							}
						}
					}
				}
			case "ext":
				if (inSp || inPic || inTbl) && len(stack) >= 2 && stack[len(stack)-2] == "xfrm" {
					for _, a := range t.Attr {
						if a.Name.Local == "cx" {
							if v, e := strconv.ParseFloat(a.Value, 64); e == nil && v > 0 {
								curW = clampPct(v / slideW * 100.0)
							}
						}
						if a.Name.Local == "cy" {
							if v, e := strconv.ParseFloat(a.Value, 64); e == nil && v > 0 {
								curH = clampPct(v / slideH * 100.0)
							}
						}
					}
				}
			case "p":
				if inSp {
					inPara = true
					curParaBuf.Reset()
				}
			case "pPr":
				if inPara {
					for _, a := range t.Attr {
						if a.Name.Local == "algn" {
							switch a.Value {
							case "ctr":
								curAlign = "center"
							case "r":
								curAlign = "right"
							default:
								curAlign = "left"
							}
						}
					}
				}
			case "rPr":
				if inSp {
					for _, a := range t.Attr {
						switch a.Name.Local {
						case "sz":
							if v, e := strconv.Atoi(a.Value); e == nil && v > 0 && curFontSize == 0 {
								curFontSize = v / 100 // hundredths of a point
							}
						case "b":
							if a.Value == "1" || a.Value == "true" {
								curBold = true
							}
						case "i":
							if a.Value == "1" || a.Value == "true" {
								curItalic = true
							}
						}
					}
				}
			case "srgbClr":
				for _, a := range t.Attr {
					if a.Name.Local == "val" && len(a.Value) == 6 {
						hexCol := "#" + a.Value
						if inBg && bgColor == "" {
							bgColor = hexCol
						} else if inSp && len(stack) >= 3 && stack[len(stack)-3] == "rPr" && curTextColor == "" {
							curTextColor = hexCol
						} else if inSp && len(stack) >= 3 && stack[len(stack)-3] == "spPr" && curFillColor == "" {
							curFillColor = hexCol
						}
					}
				}
			case "blip":
				if inPic {
					for _, a := range t.Attr {
						if a.Name.Local == "embed" || a.Name.Local == "link" {
							curImgRid = a.Value
						}
					}
				}
			case "t":
				inText = true
			}
		case xml.CharData:
			if inText {
				s := string(t)
				if inTbl {
					curCellBuf.WriteString(s)
				} else if inPara {
					curParaBuf.WriteString(s)
				}
			}
		case xml.EndElement:
			name := t.Name.Local
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			switch name {
			case "t":
				inText = false
			case "bg":
				inBg = false
			case "p":
				if inSp && inPara {
					inPara = false
					line := strings.TrimSpace(curParaBuf.String())
					if line != "" {
						curParagraphs = append(curParagraphs, line)
					}
				}
			case "tc":
				if inTbl {
					curRow = append(curRow, strings.TrimSpace(curCellBuf.String()))
				}
			case "tr":
				if inTbl && len(curRow) > 0 {
					curTableRows = append(curTableRows, curRow)
				}
			case "tbl":
				if inTbl {
					inTbl = false
					if len(curTableRows) > 0 {
						elemSeq++
						elements = append(elements, OfficeSlideElement{
							ID:   fmt.Sprintf("el_tbl_%d", elemSeq),
							Type: "table",
							X:    clampRange(curX, 2, 70),
							Y:    clampRange(curY, 8, 70),
							W:    clampRange(curW, 30, 92),
							H:    clampRange(curH, 18, 75),
							Rows: curTableRows,
						})
					}
				}
			case "pic":
				if inPic {
					inPic = false
					if curImgRid != "" {
						if target, ok := rels[curImgRid]; ok {
							mediaPath := resolveRelTarget(spath, target)
							if imgBytes, ok2 := files[mediaPath]; ok2 && len(imgBytes) > 0 && len(imgBytes) <= 12*1024*1024 {
								mime := guessImageMime(mediaPath)
								dataURL := "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(imgBytes)
								elemSeq++
								elements = append(elements, OfficeSlideElement{
									ID:       fmt.Sprintf("el_img_%d", elemSeq),
									Type:     "image",
									X:        clampRange(curX, 0, 88),
									Y:        clampRange(curY, 0, 88),
									W:        clampRange(curW, 12, 100),
									H:        clampRange(curH, 12, 100),
									ImageSrc: dataURL,
								})
							}
						}
					}
				}
			case "sp":
				if inSp {
					inSp = false
					text := strings.Join(curParagraphs, "\n")
					if strings.TrimSpace(text) != "" {
						elemSeq++
						isTitle := curPhType == "title" || curPhType == "ctrTitle"
						if curFontSize == 0 {
							if isTitle {
								curFontSize = 36
								curBold = true
							} else if curPhType == "subTitle" {
								curFontSize = 22
							} else {
								curFontSize = 18
							}
						}
						if isTitle && firstTitle == "" {
							firstTitle = curParagraphs[0]
						} else if firstTitle == "" && curFontSize >= 26 {
							firstTitle = curParagraphs[0]
						}
						if curTextColor == "" {
							if isLightHex(bgColor) {
								curTextColor = "#0f172a"
							} else {
								curTextColor = "#f8fafc"
							}
						}
						if curW < 10 {
							curW = 80
						}
						if curH < 6 {
							curH = 14
						}
						elements = append(elements, OfficeSlideElement{
							ID:       fmt.Sprintf("el_txt_%d", elemSeq),
							Type:     "text",
							X:        clampRange(curX, 2, 85),
							Y:        clampRange(curY, 2, 85),
							W:        clampRange(curW, 12, 96),
							H:        clampRange(curH, 8, 90),
							Text:     text,
							FontSize: curFontSize,
							Bold:     curBold,
							Italic:   curItalic,
							Align:    curAlign,
							Color:    curTextColor,
							BgColor:  curFillColor,
						})
					}
				}
			}
		}
	}
	return elements, bgColor, firstTitle
}

func extractAllDrawingText(xmlBytes []byte) string {
	dec := xml.NewDecoder(bytes.NewReader(xmlBytes))
	var parts []string
	inT := false
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == "t" {
				inT = true
			}
		case xml.CharData:
			if inT {
				s := strings.TrimSpace(string(t))
				if s != "" {
					parts = append(parts, s)
				}
			}
		case xml.EndElement:
			if t.Name.Local == "t" {
				inT = false
			}
		}
	}
	return strings.Join(parts, " ")
}

func parseODPBytes(raw []byte) ([]OfficeSlide, error) {
	files, err := readZipFileMap(raw)
	if err != nil {
		return nil, err
	}
	content, ok := files["content.xml"]
	if !ok {
		return nil, errors.New("отсутствует content.xml в ODP")
	}
	dec := xml.NewDecoder(bytes.NewReader(content))
	var slides []OfficeSlide
	inPage := false
	inP := false
	var lines []string
	var pBuf strings.Builder
	idx := 0
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == "page" {
				inPage = true
				lines = nil
				idx++
			} else if inPage && t.Name.Local == "p" {
				inP = true
				pBuf.Reset()
			}
		case xml.CharData:
			if inP {
				pBuf.Write(t)
			}
		case xml.EndElement:
			if t.Name.Local == "p" && inP {
				inP = false
				if s := strings.TrimSpace(pBuf.String()); s != "" {
					lines = append(lines, s)
				}
			} else if t.Name.Local == "page" && inPage {
				inPage = false
				title := fmt.Sprintf("Слайд %d", idx)
				els := []OfficeSlideElement{}
				if len(lines) > 0 {
					title = truncateUTF8(lines[0], 60)
					els = append(els, OfficeSlideElement{
						ID: fmt.Sprintf("odp_t_%d", idx), Type: "text", X: 8, Y: 10, W: 84, H: 18,
						Text: lines[0], FontSize: 34, Bold: true, Color: "#f8fafc", Align: "left",
					})
				}
				if len(lines) > 1 {
					els = append(els, OfficeSlideElement{
						ID: fmt.Sprintf("odp_b_%d", idx), Type: "text", X: 8, Y: 32, W: 84, H: 58,
						Text: strings.Join(lines[1:], "\n"), FontSize: 20, Color: "#e2e8f0", Align: "left",
					})
				}
				slides = append(slides, OfficeSlide{
					ID: fmt.Sprintf("odp_%d", idx), Title: title, Background: "#0f172a", Transition: "fade", Elements: els,
				})
			}
		}
	}
	if len(slides) == 0 {
		slides = append(slides, OfficeSlide{ID: "odp_1", Title: "Слайд 1", Background: "#0f172a", Transition: "fade"})
	}
	return slides, nil
}

// ==================== DOCX PARSER (1:1 HIGH-FIDELITY WORD RENDERER: FONTS, COLORS, SIZES, TABLES, BORDERS, LINKS & IMAGES) ====================

func docxAttrVal(attrs []xml.Attr, local string) string {
	for _, a := range attrs {
		if a.Name.Local == local {
			return a.Value
		}
	}
	return ""
}

func docxDxaToPt(raw string) (float64, bool) {
	v, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil {
		return 0, false
	}
	return v / 20.0, true
}

func docxBorderCSS(attrs []xml.Attr) (string, bool) {
	val := strings.ToLower(strings.TrimSpace(docxAttrVal(attrs, "val")))
	if val == "" || val == "none" || val == "nil" {
		return "none", true
	}
	szRaw := docxAttrVal(attrs, "sz")
	sz, err := strconv.ParseFloat(szRaw, 64)
	if err != nil || sz <= 0 {
		sz = 4
	}
	pt := sz / 8.0
	if pt < 0.5 {
		pt = 0.5
	}
	col := strings.TrimSpace(docxAttrVal(attrs, "color"))
	if col == "" || strings.EqualFold(col, "auto") {
		col = "cbd5e1"
	}
	if !strings.HasPrefix(col, "#") {
		col = "#" + col
	}
	style := "solid"
	switch val {
	case "dashed", "dashsmallgap":
		style = "dashed"
	case "dotted":
		style = "dotted"
	case "double":
		style = "double"
	}
	return fmt.Sprintf("%.2fpt %s %s", pt, style, col), true
}

func docxHighlightCSS(val string) string {
	switch strings.ToLower(strings.TrimSpace(val)) {
	case "yellow":
		return "#fef08a"
	case "green":
		return "#bbf7d0"
	case "cyan":
		return "#a5f3fc"
	case "magenta":
		return "#f5d0fe"
	case "blue":
		return "#bfdbfe"
	case "red":
		return "#fecaca"
	case "lightgray", "light_gray":
		return "#e2e8f0"
	case "darkgray", "dark_gray":
		return "#94a3b8"
	}
	return ""
}

func docxEscapeTextPreserveSpaces(txt string) string {
	esc := html.EscapeString(txt)
	if !strings.Contains(esc, "  ") && !strings.HasPrefix(esc, " ") && !strings.HasSuffix(esc, " ") {
		return esc
	}
	var b strings.Builder
	b.Grow(len(esc) + 16)
	runes := []rune(esc)
	for i, r := range runes {
		if r == ' ' {
			prevSpace := i > 0 && runes[i-1] == ' '
			nextSpace := i+1 < len(runes) && runes[i+1] == ' '
			if prevSpace || nextSpace || i == 0 || i == len(runes)-1 {
				b.WriteString("&nbsp;")
			} else {
				b.WriteRune(' ')
			}
		} else {
			b.WriteRune(r)
		}
	}
	return b.String()
}

type docxTableState struct {
	buf           strings.Builder
	gridColsPt    []float64
	fixedLayout   bool
	tblWidthPt    float64
	tblWidthPct   float64
	defaultBdr    map[string]string // top/right/bottom/left/insideH/insideV
	defaultPadPt  [4]float64        // top, right, bottom, left
	hasDefaultPad bool
}

type docxCellState struct {
	buf       strings.Builder
	widthPt   float64
	widthPct  float64
	gridSpan  int
	vAlign    string
	bgColor   string
	borders   map[string]string
	padPt     [4]float64
	hasPad    [4]bool
	vMerge    string // "restart" | "continue" | ""
	colIdx    int
}

func parseDOCXBytes(raw []byte) (string, []string, error) {
	files, err := readZipFileMap(raw)
	if err != nil {
		return "", nil, err
	}
	docXML, ok := files["word/document.xml"]
	if !ok {
		return "", nil, errors.New("в файле отсутствует word/document.xml")
	}
	rels := parseRelsXML(files["word/_rels/document.xml.rels"])

	dec := xml.NewDecoder(bytes.NewReader(docXML))
	var rootOut strings.Builder
	var tblStack []*docxTableState
	var cellStack []*docxCellState
	var rowColIdxStack []int

	currentTarget := func() *strings.Builder {
		if len(cellStack) > 0 {
			return &cellStack[len(cellStack)-1].buf
		}
		if len(tblStack) > 0 {
			return &tblStack[len(tblStack)-1].buf
		}
		return &rootOut
	}

	var pBuf strings.Builder
	var rBuf strings.Builder

	inP := false
	inPPr := false
	inPBdr := false
	inR := false
	inRPr := false
	inT := false
	inTblPr := false
	inTblBorders := false
	inTblCellMar := false
	inTcPr := false
	inTcBorders := false
	inTcMar := false
	inDrawing := false
	inHyperlink := false
	hyperlinkURL := ""
	var hyperlinkBuf strings.Builder

	// Paragraph state
	pStyle := ""
	pAlign := ""
	pSpaceBefore := -1.0
	pSpaceAfter := -1.0
	pLineHeight := 0.0
	pIndLeft := 0.0
	pIndRight := 0.0
	pIndFirst := 0.0
	pBgColor := ""
	pBorders := map[string]string{}
	pPageBreakBefore := false
	isList := false

	// Run state
	runFont := ""
	runSizePt := 0.0
	runColor := ""
	runBg := ""
	runBold := false
	runItalic := false
	runUnderline := false
	runStrike := false
	runVertAlign := ""

	// Drawing image dimensions (in px = emu / 9525)
	drawWPx := 0.0
	drawHPx := 0.0

	// Page margins from sectPr (dxa -> px)
	pgMarTopPx := 0
	pgMarLRPx := 0

	appendToPara := func(s string) {
		if inHyperlink {
			hyperlinkBuf.WriteString(s)
		} else {
			pBuf.WriteString(s)
		}
	}

	flushRun := func() {
		txt := rBuf.String()
		rBuf.Reset()
		if txt == "" {
			return
		}
		esc := docxEscapeTextPreserveSpaces(txt)
		var styles []string
		if runFont != "" {
			cleanFont := strings.ReplaceAll(runFont, `"`, "")
			styles = append(styles, fmt.Sprintf("font-family:'%s',Arial,sans-serif", cleanFont))
		}
		if runSizePt > 0 {
			styles = append(styles, fmt.Sprintf("font-size:%.2gpt", runSizePt))
		}
		if runColor != "" {
			styles = append(styles, "color:"+runColor)
		}
		if runBg != "" {
			styles = append(styles, "background-color:"+runBg)
		}
		if runBold {
			styles = append(styles, "font-weight:700")
		}
		if runItalic {
			styles = append(styles, "font-style:italic")
		}
		if runUnderline && runStrike {
			styles = append(styles, "text-decoration:underline line-through")
		} else if runUnderline {
			styles = append(styles, "text-decoration:underline")
		} else if runStrike {
			styles = append(styles, "text-decoration:line-through")
		}

		outChunk := esc
		if runVertAlign == "superscript" {
			outChunk = "<sup>" + outChunk + "</sup>"
		} else if runVertAlign == "subscript" {
			outChunk = "<sub>" + outChunk + "</sub>"
		}
		if len(styles) > 0 {
			outChunk = `<span style="` + strings.Join(styles, ";") + `">` + outChunk + `</span>`
		}
		appendToPara(outChunk)
	}

	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "tbl":
				ts := &docxTableState{
					defaultBdr: map[string]string{},
				}
				tblStack = append(tblStack, ts)
			case "tblPr":
				if len(tblStack) > 0 {
					inTblPr = true
				}
			case "tblW":
				if inTblPr && len(tblStack) > 0 {
					ts := tblStack[len(tblStack)-1]
					wType := strings.ToLower(docxAttrVal(t.Attr, "type"))
					wVal := docxAttrVal(t.Attr, "w")
					if wType == "pct" {
						if v, e := strconv.ParseFloat(wVal, 64); e == nil && v > 0 {
							ts.tblWidthPct = v / 50.0
						}
					} else if wType == "dxa" || wType == "" {
						if pt, ok2 := docxDxaToPt(wVal); ok2 && pt > 0 {
							ts.tblWidthPt = pt
						}
					}
				}
			case "tblLayout":
				if inTblPr && len(tblStack) > 0 {
					if strings.EqualFold(docxAttrVal(t.Attr, "type"), "fixed") {
						tblStack[len(tblStack)-1].fixedLayout = true
					}
				}
			case "tblBorders":
				if inTblPr && len(tblStack) > 0 {
					inTblBorders = true
				}
			case "tblCellMar":
				if inTblPr && len(tblStack) > 0 {
					inTblCellMar = true
				}
			case "gridCol":
				if len(tblStack) > 0 {
					if pt, ok2 := docxDxaToPt(docxAttrVal(t.Attr, "w")); ok2 && pt > 0 {
						tblStack[len(tblStack)-1].gridColsPt = append(tblStack[len(tblStack)-1].gridColsPt, pt)
					}
				}
			case "tr":
				if len(tblStack) > 0 {
					rowColIdxStack = append(rowColIdxStack, 0)
					tblStack[len(tblStack)-1].buf.WriteString("<tr>")
				}
			case "tc":
				if len(tblStack) > 0 {
					cIdx := 0
					if len(rowColIdxStack) > 0 {
						cIdx = rowColIdxStack[len(rowColIdxStack)-1]
					}
					cs := &docxCellState{
						gridSpan: 1,
						borders:  map[string]string{},
						colIdx:   cIdx,
					}
					cellStack = append(cellStack, cs)
				}
			case "tcPr":
				if len(cellStack) > 0 {
					inTcPr = true
				}
			case "tcW":
				if inTcPr && len(cellStack) > 0 {
					cs := cellStack[len(cellStack)-1]
					wType := strings.ToLower(docxAttrVal(t.Attr, "type"))
					wVal := docxAttrVal(t.Attr, "w")
					if wType == "pct" {
						if v, e := strconv.ParseFloat(wVal, 64); e == nil && v > 0 {
							cs.widthPct = v / 50.0
						}
					} else if wType == "dxa" || wType == "" {
						if pt, ok2 := docxDxaToPt(wVal); ok2 && pt > 0 {
							cs.widthPt = pt
						}
					}
				}
			case "gridSpan":
				if inTcPr && len(cellStack) > 0 {
					if n, e := strconv.Atoi(docxAttrVal(t.Attr, "val")); e == nil && n > 1 {
						cellStack[len(cellStack)-1].gridSpan = n
					}
				}
			case "vMerge":
				if inTcPr && len(cellStack) > 0 {
					v := strings.ToLower(docxAttrVal(t.Attr, "val"))
					if v == "restart" {
						cellStack[len(cellStack)-1].vMerge = "restart"
					} else {
						cellStack[len(cellStack)-1].vMerge = "continue"
					}
				}
			case "vAlign":
				if inTcPr && len(cellStack) > 0 {
					v := strings.ToLower(docxAttrVal(t.Attr, "val"))
					if v == "center" {
						cellStack[len(cellStack)-1].vAlign = "middle"
					} else if v == "bottom" || v == "top" {
						cellStack[len(cellStack)-1].vAlign = v
					}
				}
			case "tcBorders":
				if inTcPr && len(cellStack) > 0 {
					inTcBorders = true
				}
			case "tcMar":
				if inTcPr && len(cellStack) > 0 {
					inTcMar = true
				}
			case "top", "right", "bottom", "left", "insideH", "insideV":
				side := t.Name.Local
				if inTcBorders && len(cellStack) > 0 {
					if bCss, ok2 := docxBorderCSS(t.Attr); ok2 {
						cellStack[len(cellStack)-1].borders[side] = bCss
					}
				} else if inTblBorders && len(tblStack) > 0 {
					if bCss, ok2 := docxBorderCSS(t.Attr); ok2 {
						tblStack[len(tblStack)-1].defaultBdr[side] = bCss
					}
				} else if inPBdr && inP {
					if bCss, ok2 := docxBorderCSS(t.Attr); ok2 && bCss != "none" {
						pBorders[side] = bCss
					}
				} else if inTcMar && len(cellStack) > 0 {
					if pt, ok2 := docxDxaToPt(docxAttrVal(t.Attr, "w")); ok2 {
						cs := cellStack[len(cellStack)-1]
						switch side {
						case "top":
							cs.padPt[0], cs.hasPad[0] = pt, true
						case "right":
							cs.padPt[1], cs.hasPad[1] = pt, true
						case "bottom":
							cs.padPt[2], cs.hasPad[2] = pt, true
						case "left":
							cs.padPt[3], cs.hasPad[3] = pt, true
						}
					}
				} else if inTblCellMar && len(tblStack) > 0 {
					if pt, ok2 := docxDxaToPt(docxAttrVal(t.Attr, "w")); ok2 {
						ts := tblStack[len(tblStack)-1]
						ts.hasDefaultPad = true
						switch side {
						case "top":
							ts.defaultPadPt[0] = pt
						case "right":
							ts.defaultPadPt[1] = pt
						case "bottom":
							ts.defaultPadPt[2] = pt
						case "left":
							ts.defaultPadPt[3] = pt
						}
					}
				}
			case "shd":
				fill := strings.TrimSpace(docxAttrVal(t.Attr, "fill"))
				if fill != "" && !strings.EqualFold(fill, "auto") && !strings.EqualFold(fill, "clear") {
					if !strings.HasPrefix(fill, "#") {
						fill = "#" + fill
					}
					if inTcPr && len(cellStack) > 0 {
						cellStack[len(cellStack)-1].bgColor = fill
					} else if inRPr && inR {
						runBg = fill
					} else if inPPr && inP {
						pBgColor = fill
					}
				}
			case "p":
				inP = true
				pStyle = ""
				pAlign = ""
				pSpaceBefore = -1
				pSpaceAfter = -1
				pLineHeight = 0
				pIndLeft, pIndRight, pIndFirst = 0, 0, 0
				pBgColor = ""
				pBorders = map[string]string{}
				pPageBreakBefore = false
				isList = false
				pBuf.Reset()
			case "pPr":
				if inP {
					inPPr = true
				}
			case "pBdr":
				if inPPr {
					inPBdr = true
				}
			case "pStyle":
				if inPPr {
					pStyle = strings.ToLower(docxAttrVal(t.Attr, "val"))
				}
			case "jc":
				if inPPr {
					switch strings.ToLower(docxAttrVal(t.Attr, "val")) {
					case "center":
						pAlign = "center"
					case "right", "end":
						pAlign = "right"
					case "both", "distribute":
						pAlign = "justify"
					case "left", "start":
						pAlign = "left"
					}
				}
			case "spacing":
				if inPPr {
					if b := docxAttrVal(t.Attr, "before"); b != "" {
						if pt, ok2 := docxDxaToPt(b); ok2 {
							pSpaceBefore = pt
						}
					}
					if a := docxAttrVal(t.Attr, "after"); a != "" {
						if pt, ok2 := docxDxaToPt(a); ok2 {
							pSpaceAfter = pt
						}
					}
					if ln := docxAttrVal(t.Attr, "line"); ln != "" {
						if lv, e := strconv.ParseFloat(ln, 64); e == nil && lv > 0 {
							rule := strings.ToLower(docxAttrVal(t.Attr, "lineRule"))
							if rule == "" || rule == "auto" {
								pLineHeight = lv / 240.0
							} else {
								pLineHeight = -(lv / 20.0) // negative signals exact pt
							}
						}
					}
				}
			case "ind":
				if inPPr {
					if v := docxAttrVal(t.Attr, "left"); v != "" {
						if pt, ok2 := docxDxaToPt(v); ok2 {
							pIndLeft = pt
						}
					}
					if v := docxAttrVal(t.Attr, "right"); v != "" {
						if pt, ok2 := docxDxaToPt(v); ok2 {
							pIndRight = pt
						}
					}
					if v := docxAttrVal(t.Attr, "firstLine"); v != "" {
						if pt, ok2 := docxDxaToPt(v); ok2 {
							pIndFirst = pt
						}
					}
				}
			case "pageBreakBefore":
				if inPPr {
					val := strings.ToLower(docxAttrVal(t.Attr, "val"))
					if val != "0" && val != "false" {
						pPageBreakBefore = true
					}
				}
			case "numPr":
				if inPPr {
					isList = true
				}
			case "hyperlink":
				if inP {
					inHyperlink = true
					hyperlinkURL = ""
					hyperlinkBuf.Reset()
					rid := docxAttrVal(t.Attr, "id")
					if rid != "" {
						if target, ok2 := rels[rid]; ok2 {
							hyperlinkURL = target
						}
					}
				}
			case "r":
				if inP && !inPPr {
					inR = true
					runFont = ""
					runSizePt = 0
					runColor = ""
					runBg = ""
					runBold, runItalic, runUnderline, runStrike = false, false, false, false
					runVertAlign = ""
					rBuf.Reset()
				}
			case "rPr":
				if inR {
					inRPr = true
				}
			case "rFonts":
				if inRPr {
					f := docxAttrVal(t.Attr, "ascii")
					if f == "" {
						f = docxAttrVal(t.Attr, "hAnsi")
					}
					if f == "" {
						f = docxAttrVal(t.Attr, "cs")
					}
					if f != "" {
						runFont = f
					}
				}
			case "sz":
				if inRPr {
					if v, e := strconv.ParseFloat(docxAttrVal(t.Attr, "val"), 64); e == nil && v > 0 {
						runSizePt = v / 2.0
					}
				}
			case "color":
				if inRPr {
					c := strings.TrimSpace(docxAttrVal(t.Attr, "val"))
					if c != "" && !strings.EqualFold(c, "auto") {
						if !strings.HasPrefix(c, "#") {
							c = "#" + c
						}
						runColor = c
					}
				}
			case "highlight":
				if inRPr {
					if bg := docxHighlightCSS(docxAttrVal(t.Attr, "val")); bg != "" {
						runBg = bg
					}
				}
			case "b":
				if inRPr {
					v := strings.ToLower(docxAttrVal(t.Attr, "val"))
					runBold = (v != "0" && v != "false")
				}
			case "i":
				if inRPr {
					v := strings.ToLower(docxAttrVal(t.Attr, "val"))
					runItalic = (v != "0" && v != "false")
				}
			case "u":
				if inRPr {
					v := strings.ToLower(docxAttrVal(t.Attr, "val"))
					runUnderline = (v != "none" && v != "0" && v != "false")
				}
			case "strike", "dstrike":
				if inRPr {
					v := strings.ToLower(docxAttrVal(t.Attr, "val"))
					runStrike = (v != "0" && v != "false")
				}
			case "vertAlign":
				if inRPr {
					runVertAlign = strings.ToLower(docxAttrVal(t.Attr, "val"))
				}
			case "tab":
				if inR {
					rBuf.WriteString("    ")
				}
			case "br":
				if inP {
					flushRun()
					if strings.EqualFold(docxAttrVal(t.Attr, "type"), "page") {
						appendToPara(`<div class="luma-word-page-break" contenteditable="false" data-page-break="1"><span>— Разрыв страницы —</span></div>`)
					} else {
						appendToPara("<br/>")
					}
				}
			case "t":
				if inR {
					inT = true
				}
			case "drawing":
				if inR {
					inDrawing = true
					drawWPx, drawHPx = 0, 0
				}
			case "extent", "ext":
				if inDrawing && drawWPx == 0 {
					if cx, e1 := strconv.ParseFloat(docxAttrVal(t.Attr, "cx"), 64); e1 == nil && cx > 0 {
						drawWPx = cx / 9525.0
					}
					if cy, e2 := strconv.ParseFloat(docxAttrVal(t.Attr, "cy"), 64); e2 == nil && cy > 0 {
						drawHPx = cy / 9525.0
					}
				}
			case "blip":
				embedID := docxAttrVal(t.Attr, "embed")
				if embedID != "" {
					if target, ok2 := rels[embedID]; ok2 {
						mp := resolveRelTarget("word/document.xml", target)
						if imgBytes, ok3 := files[mp]; ok3 && len(imgBytes) <= 10*1024*1024 {
							mime := guessImageMime(mp)
							var imgStyle string
							if drawWPx > 0 && drawHPx > 0 {
								imgStyle = fmt.Sprintf("width:%.1fpx;height:%.1fpx;max-width:100%%;display:inline-block;vertical-align:middle;object-fit:contain;", drawWPx, drawHPx)
							} else {
								imgStyle = "max-width:100%;height:auto;display:inline-block;vertical-align:middle;"
							}
							appendToPara(`<img src="data:` + mime + `;base64,` + base64.StdEncoding.EncodeToString(imgBytes) + `" style="` + imgStyle + `" />`)
						}
					}
				}
			case "pgMar":
				if ptT, ok2 := docxDxaToPt(docxAttrVal(t.Attr, "top")); ok2 && ptT > 0 {
					pgMarTopPx = int(math.Round(ptT * 96.0 / 72.0))
				}
				if ptL, ok2 := docxDxaToPt(docxAttrVal(t.Attr, "left")); ok2 && ptL > 0 {
					pgMarLRPx = int(math.Round(ptL * 96.0 / 72.0))
				}
			}

		case xml.CharData:
			if inT {
				rBuf.Write(t)
			}

		case xml.EndElement:
			switch t.Name.Local {
			case "t":
				inT = false
			case "drawing":
				inDrawing = false
			case "rPr":
				inRPr = false
			case "r":
				if inR {
					flushRun()
					inR = false
				}
			case "hyperlink":
				if inHyperlink {
					inHyperlink = false
					linkInner := hyperlinkBuf.String()
					hyperlinkBuf.Reset()
					if hyperlinkURL != "" {
						pBuf.WriteString(`<a href="` + html.EscapeString(hyperlinkURL) + `" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;">` + linkInner + `</a>`)
					} else {
						pBuf.WriteString(linkInner)
					}
				}
			case "pBdr":
				inPBdr = false
			case "pPr":
				inPPr = false
			case "p":
				if inP {
					inP = false
					dst := currentTarget()
					if pPageBreakBefore {
						dst.WriteString(`<div class="luma-word-page-break" contenteditable="false" data-page-break="1"><span>— Разрыв страницы —</span></div>`)
					}
					inner := pBuf.String()
					var pStyles []string
					if pSpaceBefore >= 0 {
						pStyles = append(pStyles, fmt.Sprintf("margin-top:%.2gpt", pSpaceBefore))
					} else {
						pStyles = append(pStyles, "margin-top:0")
					}
					if pSpaceAfter >= 0 {
						pStyles = append(pStyles, fmt.Sprintf("margin-bottom:%.2gpt", pSpaceAfter))
					} else if len(cellStack) > 0 {
						pStyles = append(pStyles, "margin-bottom:0")
					} else {
						pStyles = append(pStyles, "margin-bottom:4pt")
					}
					if pLineHeight > 0 {
						pStyles = append(pStyles, fmt.Sprintf("line-height:%.2f", pLineHeight))
					} else if pLineHeight < 0 {
						pStyles = append(pStyles, fmt.Sprintf("line-height:%.2gpt", -pLineHeight))
					}
					if pAlign != "" {
						pStyles = append(pStyles, "text-align:"+pAlign)
					}
					if pIndLeft > 0 {
						pStyles = append(pStyles, fmt.Sprintf("margin-left:%.2gpt", pIndLeft))
					}
					if pIndRight > 0 {
						pStyles = append(pStyles, fmt.Sprintf("margin-right:%.2gpt", pIndRight))
					}
					if pIndFirst != 0 {
						pStyles = append(pStyles, fmt.Sprintf("text-indent:%.2gpt", pIndFirst))
					}
					if pBgColor != "" {
						pStyles = append(pStyles, "background-color:"+pBgColor)
					}
					for _, side := range []string{"top", "right", "bottom", "left"} {
						if bVal, ok2 := pBorders[side]; ok2 {
							pStyles = append(pStyles, fmt.Sprintf("border-%s:%s", side, bVal))
						}
					}
					styleAttr := ""
					if len(pStyles) > 0 {
						styleAttr = ` style="` + strings.Join(pStyles, ";") + `"`
					}

					if inner == "" {
						if len(cellStack) == 0 {
							dst.WriteString("<p" + styleAttr + "><br/></p>")
						}
					} else if strings.Contains(pStyle, "heading1") || pStyle == "1" || pStyle == "title" {
						dst.WriteString("<h1" + styleAttr + ">" + inner + "</h1>")
					} else if strings.Contains(pStyle, "heading2") || pStyle == "2" || pStyle == "subtitle" {
						dst.WriteString("<h2" + styleAttr + ">" + inner + "</h2>")
					} else if strings.Contains(pStyle, "heading3") || pStyle == "3" {
						dst.WriteString("<h3" + styleAttr + ">" + inner + "</h3>")
					} else if isList {
						dst.WriteString("<p" + styleAttr + ">• " + inner + "</p>")
					} else {
						dst.WriteString("<p" + styleAttr + ">" + inner + "</p>")
					}
				}
			case "tcBorders":
				inTcBorders = false
			case "tcMar":
				inTcMar = false
			case "tcPr":
				inTcPr = false
			case "tc":
				if len(cellStack) > 0 && len(tblStack) > 0 {
					cs := cellStack[len(cellStack)-1]
					cellStack = cellStack[:len(cellStack)-1]
					ts := tblStack[len(tblStack)-1]
					if len(rowColIdxStack) > 0 {
						rowColIdxStack[len(rowColIdxStack)-1] += cs.gridSpan
					}
					var tdStyles []string
					// Width: explicit tcW or sum of gridCols
					if cs.widthPt > 0 {
						tdStyles = append(tdStyles, fmt.Sprintf("width:%.2gpt", cs.widthPt))
					} else if cs.widthPct > 0 {
						tdStyles = append(tdStyles, fmt.Sprintf("width:%.2f%%", cs.widthPct))
					} else if len(ts.gridColsPt) > cs.colIdx {
						sumPt := 0.0
						for k := 0; k < cs.gridSpan && cs.colIdx+k < len(ts.gridColsPt); k++ {
							sumPt += ts.gridColsPt[cs.colIdx+k]
						}
						if sumPt > 0 {
							tdStyles = append(tdStyles, fmt.Sprintf("width:%.2gpt", sumPt))
						}
					}
					// Vertical alignment (Word defaults table cells to top!)
					va := cs.vAlign
					if va == "" {
						va = "top"
					}
					tdStyles = append(tdStyles, "vertical-align:"+va)

					// Cell shading
					if cs.bgColor != "" {
						tdStyles = append(tdStyles, "background-color:"+cs.bgColor)
					}

					// Cell borders: ONLY apply borders explicitly declared by tcBorders or tblBorders (NEVER invent gray grids!)
					for _, side := range []string{"top", "right", "bottom", "left"} {
						if bVal, ok2 := cs.borders[side]; ok2 {
							if bVal != "none" {
								tdStyles = append(tdStyles, fmt.Sprintf("border-%s:%s", side, bVal))
							} else {
								tdStyles = append(tdStyles, fmt.Sprintf("border-%s:none", side))
							}
						} else if bVal, ok2 := ts.defaultBdr[side]; ok2 && bVal != "none" {
							tdStyles = append(tdStyles, fmt.Sprintf("border-%s:%s", side, bVal))
						} else if (side == "top" || side == "bottom") && ts.defaultBdr["insideH"] != "" && ts.defaultBdr["insideH"] != "none" {
							tdStyles = append(tdStyles, fmt.Sprintf("border-%s:%s", side, ts.defaultBdr["insideH"]))
						} else if (side == "left" || side == "right") && ts.defaultBdr["insideV"] != "" && ts.defaultBdr["insideV"] != "none" {
							tdStyles = append(tdStyles, fmt.Sprintf("border-%s:%s", side, ts.defaultBdr["insideV"]))
						}
					}

					// Cell margins (padding)
					pad := [4]float64{2, 4, 2, 4}
					if ts.hasDefaultPad {
						pad = ts.defaultPadPt
					}
					for i := 0; i < 4; i++ {
						if cs.hasPad[i] {
							pad[i] = cs.padPt[i]
						}
					}
					tdStyles = append(tdStyles, fmt.Sprintf("padding:%.2gpt %.2gpt %.2gpt %.2gpt", pad[0], pad[1], pad[2], pad[3]))

					colspanAttr := ""
					if cs.gridSpan > 1 {
						colspanAttr = fmt.Sprintf(` colspan="%d"`, cs.gridSpan)
					}
					ts.buf.WriteString(`<td` + colspanAttr + ` style="` + strings.Join(tdStyles, ";") + `">` + cs.buf.String() + `</td>`)
				}
			case "tr":
				if len(tblStack) > 0 {
					tblStack[len(tblStack)-1].buf.WriteString("</tr>")
					if len(rowColIdxStack) > 0 {
						rowColIdxStack = rowColIdxStack[:len(rowColIdxStack)-1]
					}
				}
			case "tblBorders":
				inTblBorders = false
			case "tblCellMar":
				inTblCellMar = false
			case "tblPr":
				inTblPr = false
			case "tbl":
				if len(tblStack) > 0 {
					ts := tblStack[len(tblStack)-1]
					tblStack = tblStack[:len(tblStack)-1]
					var tblStyles []string
					tblStyles = append(tblStyles, "border-collapse:collapse", "border-spacing:0", "max-width:100%")
					if ts.fixedLayout || len(ts.gridColsPt) > 0 {
						tblStyles = append(tblStyles, "table-layout:fixed")
					}
					if ts.tblWidthPt > 0 {
						tblStyles = append(tblStyles, fmt.Sprintf("width:%.2gpt", ts.tblWidthPt))
					} else if ts.tblWidthPct > 0 {
						tblStyles = append(tblStyles, fmt.Sprintf("width:%.2f%%", ts.tblWidthPct))
					} else if len(ts.gridColsPt) > 0 {
						sumPt := 0.0
						for _, g := range ts.gridColsPt {
							sumPt += g
						}
						if sumPt > 0 {
							tblStyles = append(tblStyles, fmt.Sprintf("width:%.2gpt", sumPt))
						} else {
							tblStyles = append(tblStyles, "width:100%")
						}
					} else {
						tblStyles = append(tblStyles, "width:100%")
					}
					tblStyles = append(tblStyles, "margin:0")

					var colgroup strings.Builder
					if len(ts.gridColsPt) > 0 {
						colgroup.WriteString("<colgroup>")
						for _, g := range ts.gridColsPt {
							colgroup.WriteString(fmt.Sprintf(`<col style="width:%.2gpt"/>`, g))
						}
						colgroup.WriteString("</colgroup>")
					}

					dst := currentTarget()
					dst.WriteString(`<table style="` + strings.Join(tblStyles, ";") + `">` + colgroup.String() + `<tbody>` + ts.buf.String() + `</tbody></table>`)
				}
			}
		}
	}

	res := rootOut.String()
	if strings.TrimSpace(res) == "" {
		res = "<p></p>"
	} else {
		metaAttr := ` data-docx-fidelity="1"`
		if pgMarTopPx > 0 {
			metaAttr += fmt.Sprintf(` data-pg-mar-top="%d"`, pgMarTopPx)
		}
		if pgMarLRPx > 0 {
			metaAttr += fmt.Sprintf(` data-pg-mar-lr="%d"`, pgMarLRPx)
		}
		res = `<div class="luma-docx-fidelity"` + metaAttr + `>` + res + `</div>`
	}
	return res, nil, nil
}


func parseODTBytes(raw []byte) (string, error) {
	files, err := readZipFileMap(raw)
	if err != nil {
		return "", err
	}
	content, ok := files["content.xml"]
	if !ok {
		return "", errors.New("отсутствует content.xml в ODT")
	}
	dec := xml.NewDecoder(bytes.NewReader(content))
	var out strings.Builder
	var buf strings.Builder
	tag := ""
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == "p" || t.Name.Local == "h" {
				tag = t.Name.Local
				buf.Reset()
			}
		case xml.CharData:
			if tag != "" {
				buf.Write(t)
			}
		case xml.EndElement:
			if (t.Name.Local == "p" || t.Name.Local == "h") && tag == t.Name.Local {
				txt := strings.TrimSpace(buf.String())
				if txt != "" {
					if tag == "h" {
						out.WriteString("<h2>" + html.EscapeString(txt) + "</h2>")
					} else {
						out.WriteString("<p>" + html.EscapeString(txt) + "</p>")
					}
				}
				tag = ""
			}
		}
	}
	return out.String(), nil
}

// ==================== XLSX PARSER (MULTI-SHEET EXCEL WITH SHARED STRINGS & FORMULAS) ====================

func parseXLSXBytes(raw []byte) ([]OfficeSheet, []string, error) {
	files, err := readZipFileMap(raw)
	if err != nil {
		return nil, nil, err
	}

	// 1. Parse sharedStrings.xml
	var shared []string
	if ssData, ok := files["xl/sharedStrings.xml"]; ok {
		dec := xml.NewDecoder(bytes.NewReader(ssData))
		inSi := false
		inT := false
		var cur strings.Builder
		for {
			tok, err := dec.Token()
			if err != nil {
				break
			}
			switch t := tok.(type) {
			case xml.StartElement:
				if t.Name.Local == "si" {
					inSi = true
					cur.Reset()
				} else if inSi && t.Name.Local == "t" {
					inT = true
				}
			case xml.CharData:
				if inT {
					cur.Write(t)
				}
			case xml.EndElement:
				if t.Name.Local == "t" {
					inT = false
				} else if t.Name.Local == "si" && inSi {
					inSi = false
					shared = append(shared, cur.String())
				}
			}
		}
	}

	// 2. Discover sheets from workbook.xml
	type sheetRef struct {
		name string
		path string
	}
	var refs []sheetRef
	wbDefinedNames := map[string]string{}
	if wbData, ok := files["xl/workbook.xml"]; ok {
		wbRels := parseRelsXML(files["xl/_rels/workbook.xml.rels"])
		dec := xml.NewDecoder(bytes.NewReader(wbData))
		inDefName := false
		curDefName := ""
		var defBuf strings.Builder
		for {
			tok, err := dec.Token()
			if err != nil {
				break
			}
			switch se := tok.(type) {
			case xml.StartElement:
				if se.Name.Local == "sheet" {
					var name, rid string
					for _, a := range se.Attr {
						if a.Name.Local == "name" {
							name = a.Value
						}
						if a.Name.Local == "id" {
							rid = a.Value
						}
					}
					if target, ok2 := wbRels[rid]; ok2 {
						p := resolveRelTarget("xl/workbook.xml", target)
						if _, exists := files[p]; exists {
							refs = append(refs, sheetRef{name: nonEmpty(name, "Лист"), path: p})
						}
					}
				} else if se.Name.Local == "definedName" {
					curDefName = ""
					for _, a := range se.Attr {
						if a.Name.Local == "name" {
							curDefName = a.Value
						}
					}
					if curDefName != "" && !strings.HasPrefix(curDefName, "_xlnm.") {
						inDefName = true
						defBuf.Reset()
					}
				}
			case xml.CharData:
				if inDefName {
					defBuf.Write(se)
				}
			case xml.EndElement:
				if se.Name.Local == "definedName" && inDefName {
					inDefName = false
					if val := strings.TrimSpace(defBuf.String()); val != "" {
						wbDefinedNames[curDefName] = val
					}
				}
			}
		}
	}
	if len(refs) == 0 {
		for k := range files {
			if strings.HasPrefix(k, "xl/worksheets/sheet") && strings.HasSuffix(k, ".xml") {
				refs = append(refs, sheetRef{name: strings.TrimSuffix(path.Base(k), ".xml"), path: k})
			}
		}
		sort.Slice(refs, func(i, j int) bool { return refs[i].path < refs[j].path })
	}
	if len(refs) == 0 {
		return nil, nil, errors.New("в книге Excel не найдены листы")
	}

	var sheets []OfficeSheet
	for idx, ref := range refs {
		sdata := files[ref.path]
		cells := map[string]string{}
		maxRow := 24
		maxCol := 10
		freezeRows, freezeCols := 0, 0
		tabColor := ""
		colWidths := map[int]int{}
		rowHeights := map[int]int{}
		var merges []string
		dec := xml.NewDecoder(bytes.NewReader(sdata))

		curRef := ""
		curType := ""
		inV := false
		inF := false
		inInlineT := false
		var vBuf, fBuf, tBuf strings.Builder

		for {
			tok, err := dec.Token()
			if err != nil {
				break
			}
			switch t := tok.(type) {
			case xml.StartElement:
				switch t.Name.Local {
				case "col":
					var minC, maxC int
					var wVal float64
					for _, a := range t.Attr {
						switch a.Name.Local {
						case "min":
							if n, err := strconv.Atoi(strings.TrimSpace(a.Value)); err == nil {
								minC = n
							}
						case "max":
							if n, err := strconv.Atoi(strings.TrimSpace(a.Value)); err == nil {
								maxC = n
							}
						case "width":
							if wf, err := strconv.ParseFloat(strings.TrimSpace(a.Value), 64); err == nil {
								wVal = wf
							}
						}
					}
					if minC >= 1 && maxC >= minC && wVal > 0 {
						px := int(math.Round(wVal * 7.0))
						if px < 36 {
							px = 36
						} else if px > 600 {
							px = 600
						}
						if maxC > 200 {
							maxC = 200
						}
						for c := minC - 1; c <= maxC-1; c++ {
							colWidths[c] = px
						}
					}
				case "row":
					var rNum int
					var htVal float64
					for _, a := range t.Attr {
						switch a.Name.Local {
						case "r":
							if n, err := strconv.Atoi(strings.TrimSpace(a.Value)); err == nil {
								rNum = n
							}
						case "ht":
							if hf, err := strconv.ParseFloat(strings.TrimSpace(a.Value), 64); err == nil {
								htVal = hf
							}
						}
					}
					if rNum >= 1 && htVal > 0 {
						px := int(math.Round(htVal / 0.75))
						if px < 18 {
							px = 18
						} else if px > 400 {
							px = 400
						}
						rowHeights[rNum-1] = px
					}
				case "tabColor":
					for _, a := range t.Attr {
						if a.Name.Local == "rgb" && len(a.Value) >= 6 {
							rgb := a.Value
							if len(rgb) == 8 {
								rgb = rgb[2:]
							}
							if hex := cleanHex6(rgb); hex != "" {
								tabColor = "#" + hex
							}
						}
					}
				case "mergeCell":
					for _, a := range t.Attr {
						if a.Name.Local == "ref" && strings.TrimSpace(a.Value) != "" {
							merges = append(merges, strings.TrimSpace(a.Value))
						}
					}
				case "pane":
					var state, xs, ys string
					for _, a := range t.Attr {
						switch a.Name.Local {
						case "state":
							state = a.Value
						case "xSplit":
							xs = a.Value
						case "ySplit":
							ys = a.Value
						}
					}
					if state == "frozen" {
						if xf, err := strconv.ParseFloat(xs, 64); err == nil && xf > 0 {
							freezeCols = int(math.Round(xf))
						}
						if yf, err := strconv.ParseFloat(ys, 64); err == nil && yf > 0 {
							freezeRows = int(math.Round(yf))
						}
					}
				case "c":
					curRef = ""
					curType = ""
					vBuf.Reset()
					fBuf.Reset()
					tBuf.Reset()
					for _, a := range t.Attr {
						if a.Name.Local == "r" {
							curRef = strings.ToUpper(a.Value)
						}
						if a.Name.Local == "t" {
							curType = a.Value
						}
					}
				case "v":
					inV = true
				case "f":
					inF = true
				case "t":
					inInlineT = true
				}
			case xml.CharData:
				if inV {
					vBuf.Write(t)
				} else if inF {
					fBuf.Write(t)
				} else if inInlineT {
					tBuf.Write(t)
				}
			case xml.EndElement:
				switch t.Name.Local {
				case "v":
					inV = false
				case "f":
					inF = false
				case "t":
					inInlineT = false
				case "c":
					if curRef != "" {
						val := ""
						if fStr := strings.TrimSpace(fBuf.String()); fStr != "" {
							val = "=" + strings.TrimPrefix(fStr, "=")
						} else if curType == "s" {
							if idx, err := strconv.Atoi(strings.TrimSpace(vBuf.String())); err == nil && idx >= 0 && idx < len(shared) {
								val = shared[idx]
							}
						} else if curType == "inlineStr" {
							val = tBuf.String()
						} else if curType == "b" {
							if strings.TrimSpace(vBuf.String()) == "1" {
								val = "TRUE"
							} else {
								val = "FALSE"
							}
						} else {
							val = strings.TrimSpace(vBuf.String())
						}
						if val != "" {
							cells[curRef] = val
							cIdx, rIdx := parseCellCoord(curRef)
							if rIdx+4 > maxRow {
								maxRow = minInt(rIdx+4, 200)
							}
							if cIdx+2 > maxCol {
								maxCol = minInt(cIdx+2, 26)
							}
						}
					}
				}
			}
		}

		// Parse worksheet relationships for comments and embedded charts
		styles := map[string]CellMeta{}
		var parsedCharts []OfficeExcelChart
		shRelPath := path.Dir(ref.path) + "/_rels/" + path.Base(ref.path) + ".rels"
		if relBytes, ok := files[shRelPath]; ok {
			shRels := parseRelsXML(relBytes)
			for _, target := range shRels {
				resolved := resolveRelTarget(ref.path, target)
				if strings.Contains(resolved, "comments") {
					if cBytes, ok := files[resolved]; ok {
						for refCell, txt := range parseXLSXCommentsXML(cBytes) {
							m := styles[refCell]
							m.Note = txt
							styles[refCell] = m
						}
					}
				} else if strings.Contains(resolved, "drawing") {
					drRelPath := path.Dir(resolved) + "/_rels/" + path.Base(resolved) + ".rels"
					if drRelBytes, ok := files[drRelPath]; ok {
						drRels := parseRelsXML(drRelBytes)
						var drKeys []string
						for rk := range drRels {
							drKeys = append(drKeys, rk)
						}
						sort.Strings(drKeys)
						for ci, rk := range drKeys {
							chPath := resolveRelTarget(resolved, drRels[rk])
							if chBytes, ok := files[chPath]; ok && strings.Contains(chPath, "chart") {
								if ch, ok := parseXLSXChartXML(chBytes, ci); ok {
									parsedCharts = append(parsedCharts, ch)
								}
							}
						}
					}
				}
			}
		}

		sh := OfficeSheet{
			Name:           ref.name,
			Cells:          cells,
			Styles:         styles,
			Rows:           maxRow,
			Cols:           maxCol,
			FreezeRows:     freezeRows,
			FreezeCols:     freezeCols,
			FreezeHeader:   freezeRows >= 1,
			FreezeFirstCol: freezeCols >= 1,
			TabColor:       tabColor,
			Merges:         merges,
			Charts:         parsedCharts,
		}
		if len(colWidths) > 0 {
			sh.ColWidths = colWidths
		}
		if len(rowHeights) > 0 {
			sh.RowHeights = rowHeights
		}
		if idx == 0 && len(wbDefinedNames) > 0 {
			sh.DefinedNames = wbDefinedNames
		}
		sheets = append(sheets, sh)
	}
	return sheets, nil, nil
}

func parseXLSXCommentsXML(data []byte) map[string]string {
	out := map[string]string{}
	dec := xml.NewDecoder(bytes.NewReader(data))
	curRef := ""
	inText := false
	var buf strings.Builder
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == "comment" {
				curRef = ""
				buf.Reset()
				for _, a := range t.Attr {
					if a.Name.Local == "ref" {
						curRef = strings.ToUpper(a.Value)
					}
				}
			} else if t.Name.Local == "t" && curRef != "" {
				inText = true
			}
		case xml.CharData:
			if inText {
				buf.Write(t)
			}
		case xml.EndElement:
			if t.Name.Local == "t" {
				inText = false
			} else if t.Name.Local == "comment" && curRef != "" {
				if txt := strings.TrimSpace(buf.String()); txt != "" {
					out[curRef] = txt
				}
				curRef = ""
			}
		}
	}
	return out
}

var xlsxRangeRefRe = regexp.MustCompile(`!\$?([A-Za-z]{1,3})\$?(\d+):\$?[A-Za-z]{1,3}\$?(\d+)`)

func parseXLSXChartXML(data []byte, idx int) (OfficeExcelChart, bool) {
	s := string(data)
	chType := "bar"
	switch {
	case strings.Contains(s, "<c:lineChart"):
		chType = "line"
	case strings.Contains(s, "<c:areaChart"):
		chType = "area"
	case strings.Contains(s, "<c:pieChart"):
		chType = "pie"
	case strings.Contains(s, "<c:doughnutChart"):
		chType = "donut"
	case strings.Contains(s, "<c:scatterChart"):
		chType = "scatter"
	case strings.Contains(s, "<c:radarChart"):
		chType = "radar"
	case strings.Contains(s, `<c:barDir val="bar"`):
		chType = "hbar"
	}
	title := fmt.Sprintf("Диаграмма %d", idx+1)
	if tm := regexp.MustCompile(`<c:title>[\s\S]*?<a:t[^>]*>([^<]+)</a:t>`).FindStringSubmatch(s); len(tm) == 2 {
		title = html.UnescapeString(tm[1])
	}
	labelCol := 0
	var serCols []int
	startRow, endRow := 2, 5
	gotCat := false
	for _, sm := range regexp.MustCompile(`<c:ser>([\s\S]*?)</c:ser>`).FindAllStringSubmatch(s, -1) {
		body := sm[1]
		if !gotCat {
			if cm := regexp.MustCompile(`<c:(?:cat|xVal)>[\s\S]*?<c:f>([^<]+)</c:f>`).FindStringSubmatch(body); len(cm) == 2 {
				if rm := xlsxRangeRefRe.FindStringSubmatch(html.UnescapeString(cm[1])); len(rm) == 4 {
					lc, r1 := parseCellCoord(rm[1] + rm[2])
					_, r2 := parseCellCoord(rm[1] + rm[3])
					labelCol = lc
					startRow, endRow = r1+1, r2+1
					gotCat = true
				}
			}
		}
		if vm := regexp.MustCompile(`<c:(?:val|yVal)>[\s\S]*?<c:f>([^<]+)</c:f>`).FindStringSubmatch(body); len(vm) == 2 {
			if rm := xlsxRangeRefRe.FindStringSubmatch(html.UnescapeString(vm[1])); len(rm) == 4 {
				vc, r1 := parseCellCoord(rm[1] + rm[2])
				_, r2 := parseCellCoord(rm[1] + rm[3])
				serCols = append(serCols, vc)
				if !gotCat {
					startRow, endRow = r1+1, r2+1
				}
			}
		}
	}
	if len(serCols) == 0 {
		return OfficeExcelChart{}, false
	}
	return OfficeExcelChart{
		ID:         fmt.Sprintf("ch_imp_%d", idx+1),
		Type:       chType,
		Title:      title,
		LabelCol:   labelCol,
		ValueCol:   serCols[0],
		SeriesCols: serCols,
		StartRow:   startRow,
		EndRow:     endRow,
		ShowLegend: strings.Contains(s, "<c:legend"),
		ShowLabels: strings.Contains(s, "<c:dLbls"),
	}, true
}

func parseODSBytes(raw []byte) ([]OfficeSheet, error) {
	files, err := readZipFileMap(raw)
	if err != nil {
		return nil, err
	}
	content, ok := files["content.xml"]
	if !ok {
		return nil, errors.New("отсутствует content.xml в ODS")
	}
	dec := xml.NewDecoder(bytes.NewReader(content))
	var sheets []OfficeSheet
	inTable := false
	sheetName := "Лист 1"
	cells := map[string]string{}
	rowIdx := 0
	colIdx := 0
	inP := false
	var pBuf strings.Builder
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "table":
				inTable = true
				cells = map[string]string{}
				rowIdx = 0
				sheetName = fmt.Sprintf("Лист %d", len(sheets)+1)
				for _, a := range t.Attr {
					if a.Name.Local == "name" && a.Value != "" {
						sheetName = a.Value
					}
				}
			case "table-row":
				if inTable {
					rowIdx++
					colIdx = 0
				}
			case "table-cell":
				if inTable {
					colIdx++
					pBuf.Reset()
				}
			case "p":
				if inTable {
					inP = true
				}
			}
		case xml.CharData:
			if inP {
				pBuf.Write(t)
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "p":
				inP = false
			case "table-cell":
				if inTable && colIdx <= 26 && rowIdx <= 200 {
					if s := strings.TrimSpace(pBuf.String()); s != "" {
						cells[fmt.Sprintf("%s%d", colIndexToLetters(colIdx-1), rowIdx)] = s
					}
				}
			case "table":
				if inTable {
					inTable = false
					sheets = append(sheets, OfficeSheet{
						Name: sheetName, Cells: cells, Rows: maxInt(24, rowIdx+4), Cols: 12,
					})
				}
			}
		}
	}
	if len(sheets) == 0 {
		sheets = append(sheets, OfficeSheet{Name: "Лист 1", Cells: map[string]string{}, Rows: 24, Cols: 10})
	}
	return sheets, nil
}

var cp1251Table = [128]rune{
	0x0402, 0x0403, 0x201A, 0x0453, 0x201E, 0x2026, 0x2020, 0x2021, 0x20AC, 0x2030, 0x0409, 0x2039, 0x040A, 0x040C, 0x040B, 0x040F,
	0x0452, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x0098, 0x2122, 0x0459, 0x203A, 0x045A, 0x045C, 0x045B, 0x045F,
	0x00A0, 0x040E, 0x045E, 0x0408, 0x00A4, 0x0490, 0x00A6, 0x00A7, 0x0401, 0x00A9, 0x0404, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x0407,
	0x00B0, 0x00B1, 0x0406, 0x0456, 0x0491, 0x00B5, 0x00B6, 0x00B7, 0x0451, 0x2116, 0x0454, 0x00BB, 0x0458, 0x0405, 0x0455, 0x0457,
	0x0410, 0x0411, 0x0412, 0x0413, 0x0414, 0x0415, 0x0416, 0x0417, 0x0418, 0x0419, 0x041A, 0x041B, 0x041C, 0x041D, 0x041E, 0x041F,
	0x0420, 0x0421, 0x0422, 0x0423, 0x0424, 0x0425, 0x0426, 0x0427, 0x0428, 0x0429, 0x042A, 0x042B, 0x042C, 0x042D, 0x042E, 0x042F,
	0x0430, 0x0431, 0x0432, 0x0433, 0x0434, 0x0435, 0x0436, 0x0437, 0x0438, 0x0439, 0x043A, 0x043B, 0x043C, 0x043D, 0x043E, 0x043F,
	0x0440, 0x0441, 0x0442, 0x0443, 0x0444, 0x0445, 0x0446, 0x0447, 0x0448, 0x0449, 0x044A, 0x044B, 0x044C, 0x044D, 0x044E, 0x044F,
}

func decodeCP1251(raw []byte) string {
	var b strings.Builder
	b.Grow(len(raw) * 2)
	for _, ch := range raw {
		if ch < 0x80 {
			b.WriteByte(ch)
		} else {
			b.WriteRune(cp1251Table[ch-0x80])
		}
	}
	return b.String()
}

func parseDelimitedSheet(name string, raw []byte, delim rune) OfficeSheet {
	trimmed := bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})
	var text string
	if utf8.Valid(trimmed) {
		text = string(trimmed)
	} else {
		text = decodeCP1251(trimmed)
	}
	firstLine := text
	if idx := strings.IndexAny(text, "\r\n"); idx >= 0 {
		firstLine = text[:idx]
	}
	if delim == ',' && strings.Contains(firstLine, ";") && !strings.Contains(firstLine, ",") {
		delim = ';'
	}
	r := csv.NewReader(strings.NewReader(text))
	r.Comma = delim
	r.FieldsPerRecord = -1
	r.LazyQuotes = true
	records, _ := r.ReadAll()
	cells := map[string]string{}
	maxCols := 10
	for ri, row := range records {
		if ri >= 250 {
			break
		}
		if len(row) > maxCols {
			maxCols = minInt(len(row), 26)
		}
		for ci, val := range row {
			if ci >= 26 {
				break
			}
			v := strings.TrimSpace(val)
			if v != "" {
				cells[fmt.Sprintf("%s%d", colIndexToLetters(ci), ri+1)] = v
			}
		}
	}
	return OfficeSheet{
		Name:  nonEmpty(name, "Лист 1"),
		Cells: cells,
		Rows:  maxInt(24, minInt(len(records)+5, 250)),
		Cols:  maxCols,
	}
}

func jsonObjectsToSheet(name string, rows []map[string]interface{}) OfficeSheet {
	keySet := map[string]bool{}
	var keys []string
	for _, r := range rows {
		for k := range r {
			if !keySet[k] {
				keySet[k] = true
				keys = append(keys, k)
			}
		}
	}
	sort.Strings(keys)
	cells := map[string]string{}
	for ci, k := range keys {
		if ci >= 26 {
			break
		}
		cells[fmt.Sprintf("%s1", colIndexToLetters(ci))] = k
	}
	for ri, r := range rows {
		if ri >= 200 {
			break
		}
		for ci, k := range keys {
			if ci >= 26 {
				break
			}
			if v, ok := r[k]; ok && v != nil {
				cells[fmt.Sprintf("%s%d", colIndexToLetters(ci), ri+2)] = fmt.Sprintf("%v", v)
			}
		}
	}
	return OfficeSheet{Name: nonEmpty(name, "Данные"), Cells: cells, Rows: maxInt(24, len(rows)+5), Cols: maxInt(10, minInt(len(keys)+2, 26))}
}

// ==================== ENTRYPOINT: EXPORT TO ANY FORMAT (.pptx, .docx, .xlsx, .html, .md, .csv, .tsv, .rtf, .txt, .json) ====================

func ExportOfficeDocument(req OfficeExportRequest) OfficeExportResponse {
	fmtExt := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Format), "."))
	if fmtExt == "" {
		switch req.Kind {
		case "slides":
			fmtExt = "pptx"
		case "sheets":
			fmtExt = "xlsx"
		default:
			fmtExt = "docx"
		}
	}
	stem := strings.TrimSpace(req.FileName)
	if stem == "" {
		stem = strings.TrimSpace(req.Title)
	}
	if stem == "" {
		stem = "Luma_Document"
	}
	stem = strings.TrimSuffix(stem, filepath.Ext(stem))
	outName := stem + "." + fmtExt

	var outBytes []byte
	var mime string
	var err error

	switch fmtExt {
	case "pptx":
		reqCopy := req
		reqCopy.Title = nonEmpty(req.Title, stem)
		outBytes, err = buildPPTXBytesFromReq(reqCopy)
		mime = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
	case "docx":
		reqCopy := req
		reqCopy.Title = nonEmpty(req.Title, stem)
		outBytes, err = buildDOCXBytesFromReq(reqCopy)
		mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	case "xlsx":
		outBytes, err = buildXLSXBytes(req.Sheets)
		mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	case "csv", "tsv":
		delim := ','
		mime = "text/csv; charset=utf-8"
		if fmtExt == "tsv" {
			delim = '\t'
			mime = "text/tab-separated-values; charset=utf-8"
		}
		outBytes = buildDelimitedBytes(req.Sheets, delim)
	case "html", "htm":
		outBytes = buildStandaloneHTML(req)
		mime = "text/html; charset=utf-8"
	case "md":
		outBytes = buildMarkdownBytes(req)
		mime = "text/markdown; charset=utf-8"
	case "rtf":
		outBytes = buildRTFBytes(nonEmpty(req.Title, stem), req.DocHTML, req.DocText)
		mime = "application/rtf"
	case "txt":
		outBytes = buildPlainTextBytes(req)
		mime = "text/plain; charset=utf-8"
	case "json":
		outBytes, err = json.MarshalIndent(map[string]interface{}{
			"app":      "Luma Office Studio 1.5.1",
			"kind":     req.Kind,
			"title":    nonEmpty(req.Title, stem),
			"doc_html": req.DocHTML,
			"sheets":   req.Sheets,
			"slides":   req.Slides,
			"saved_at": time.Now().Format(time.RFC3339),
		}, "", "  ")
		mime = "application/json; charset=utf-8"
	default:
		return OfficeExportResponse{OK: false, Error: "Неподдерживаемый формат экспорта: " + fmtExt}
	}

	if err != nil {
		return OfficeExportResponse{OK: false, Error: "Ошибка экспорта: " + err.Error()}
	}

	return OfficeExportResponse{
		OK:         true,
		FileName:   outName,
		MimeType:   mime,
		Base64Data: base64.StdEncoding.EncodeToString(outBytes),
		SizeBytes:  len(outBytes),
	}
}

// ==================== BUILD REAL STANDARDS-COMPLIANT .PPTX ====================

func pptxShapeGeom(kind string) string {
	switch kind {
	case "rounded":
		return "roundRect"
	case "circle":
		return "ellipse"
	case "triangle":
		return "triangle"
	case "diamond":
		return "diamond"
	case "arrow_right":
		return "rightArrow"
	case "arrow_left":
		return "leftArrow"
	case "arrow_up":
		return "upArrow"
	case "arrow_down":
		return "downArrow"
	case "star":
		return "star5"
	case "heart":
		return "heart"
	case "pentagon":
		return "pentagon"
	case "hexagon":
		return "hexagon"
	case "callout":
		return "wedgeRoundRectCallout"
	case "banner":
		return "ribbon"
	case "badge":
		return "star12"
	case "cylinder":
		return "can"
	case "line":
		return "line"
	default:
		return "rect"
	}
}

func buildPPTXChartXML(title, chartType string, data []OfficeSlideChartPoint) string {
	if len(data) == 0 {
		data = []OfficeSlideChartPoint{{Label: "Q1", Value: 10}, {Label: "Q2", Value: 20}}
	}
	var cats, vals strings.Builder
	for i, pt := range data {
		cats.WriteString(fmt.Sprintf(`<c:pt idx="%d"><c:v>%s</c:v></c:pt>`, i, xmlEsc(pt.Label)))
		vals.WriteString(fmt.Sprintf(`<c:pt idx="%d"><c:v>%s</c:v></c:pt>`, i, strconv.FormatFloat(pt.Value, 'f', -1, 64)))
	}
	series := fmt.Sprintf(
		`<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>%s</c:v></c:tx>`+
			`<c:cat><c:strLit><c:ptCount val="%d"/>%s</c:strLit></c:cat>`+
			`<c:val><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="%d"/>%s</c:numLit></c:val></c:ser>`,
		xmlEsc(nonEmpty(title, "Ряд 1")), len(data), cats.String(), len(data), vals.String(),
	)
	var plot string
	switch chartType {
	case "pie":
		plot = `<c:pieChart><c:varyColors val="1"/>` + series + `</c:pieChart>`
	case "line":
		plot = `<c:lineChart><c:grouping val="standard"/>` + series + `<c:axId val="1"/><c:axId val="2"/></c:lineChart>` +
			`<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx>` +
			`<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>`
	default:
		plot = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>` + series + `<c:axId val="1"/><c:axId val="2"/></c:barChart>` +
			`<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx>` +
			`<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>`
	}
	titleXML := ""
	if strings.TrimSpace(title) != "" {
		titleXML = fmt.Sprintf(`<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ru-RU"/><a:t>%s</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`, xmlEsc(title))
	}
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
		`<c:chart>` + titleXML + `<c:plotArea><c:layout/>` + plot + `</c:plotArea>` +
		`<c:legend><c:legendPos val="b"/></c:legend></c:chart></c:chartSpace>`
}

func buildPPTXBytes(title string, slides []OfficeSlide) ([]byte, error) {
	return buildPPTXBytesFromReq(OfficeExportRequest{Title: title, Slides: slides})
}

func buildPPTXBytesFromReq(req OfficeExportRequest) ([]byte, error) {
	title := req.Title
	slides := req.Slides
	if len(slides) == 0 {
		slides = []OfficeSlide{{
			ID: "sl_1", Title: title, Background: "#0f172a",
			Elements: []OfficeSlideElement{{
				ID: "el_1", Type: "text", X: 10, Y: 36, W: 80, H: 22,
				Text: title, FontSize: 40, Bold: true, Align: "center", Color: "#ffffff",
			}},
		}}
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	addFile := func(name string, data []byte) error {
		w, err := zw.Create(name)
		if err != nil {
			return err
		}
		_, err = w.Write(data)
		return err
	}

	const slideW = 12192000 // 16:9 widescreen EMUs (13.333 in)
	const slideH = 6858000  // 7.5 in

	var ctOverrides strings.Builder
	var presSlideList strings.Builder
	var presRels strings.Builder
	mediaIdx := 0
	chartIdx := 0
	notesIdx := 0
	mediaExts := map[string]string{}

	for i, sl := range slides {
		sNum := i + 1
		ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/ppt/slides/slide%d.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`, sNum))
		presSlideList.WriteString(fmt.Sprintf(`<p:sldId id="%d" r:id="rId%d"/>`, 255+sNum, sNum+1))
		presRels.WriteString(fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide%d.xml"/>`, sNum+1, sNum))

		var spTree strings.Builder
		var slRels strings.Builder
		slRels.WriteString(`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`)
		relSeq := 2
		shapeId := 2

		for _, el := range sl.Elements {
			xEmu := int64(el.X / 100.0 * slideW)
			yEmu := int64(el.Y / 100.0 * slideH)
			wEmu := int64(maxFloat(el.W, 4) / 100.0 * slideW)
			hEmu := int64(maxFloat(el.H, 2) / 100.0 * slideH)
			rotAttr := ""
			if el.Rotate != 0 {
				rotAttr = fmt.Sprintf(` rot="%d"`, int(math.Round(el.Rotate*60000)))
			}

			if el.Type == "image" && strings.HasPrefix(el.ImageSrc, "data:image/") {
				parts := strings.SplitN(el.ImageSrc, ",", 2)
				if len(parts) == 2 {
					rawImg, decErr := base64.StdEncoding.DecodeString(parts[1])
					if decErr == nil && len(rawImg) > 0 {
						imgExt := "png"
						imgMime := "image/png"
						if strings.Contains(parts[0], "jpeg") || strings.Contains(parts[0], "jpg") {
							imgExt = "jpg"
							imgMime = "image/jpeg"
						} else if strings.Contains(parts[0], "webp") {
							imgExt = "webp"
							imgMime = "image/webp"
						}
						mediaIdx++
						mediaName := fmt.Sprintf("image%d.%s", mediaIdx, imgExt)
						mediaExts[imgExt] = imgMime
						_ = addFile("ppt/media/"+mediaName, rawImg)
						rid := fmt.Sprintf("rId%d", relSeq)
						relSeq++
						slRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/%s"/>`, rid, mediaName))
						shapeId++
						spTree.WriteString(fmt.Sprintf(
							`<p:pic><p:nvPicPr><p:cNvPr id="%d" name="Picture %d"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>`+
								`<p:blipFill><a:blip r:embed="%s"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>`+
								`<p:spPr><a:xfrm%s><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
							shapeId, shapeId, rid, rotAttr, xEmu, yEmu, wEmu, hEmu,
						))
					}
				}
				continue
			}

			if el.Type == "chart" && len(el.ChartData) > 0 {
				chartIdx++
				cName := fmt.Sprintf("chart%d.xml", chartIdx)
				_ = addFile("ppt/charts/"+cName, []byte(buildPPTXChartXML(el.ChartTitle, el.ChartType, el.ChartData)))
				ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/ppt/charts/%s" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`, cName))
				rid := fmt.Sprintf("rId%d", relSeq)
				relSeq++
				slRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/%s"/>`, rid, cName))
				shapeId++
				spTree.WriteString(fmt.Sprintf(
					`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="%d" name="Chart %d"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>`+
						`<p:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></p:xfrm>`+
						`<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">`+
						`<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="%s"/>`+
						`</a:graphicData></a:graphic></p:graphicFrame>`,
					shapeId, shapeId, xEmu, yEmu, wEmu, hEmu, rid,
				))
				continue
			}

			if el.Type == "table" && len(el.Rows) > 0 {
				shapeId++
				cols := len(el.Rows[0])
				if cols < 1 {
					cols = 1
				}
				colW := wEmu / int64(cols)
				rowH := hEmu / int64(len(el.Rows))
				hdrHex := nonEmpty(cleanHex6(el.BgColor), "B7472A")
				var tbl strings.Builder
				tbl.WriteString(`<a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>`)
				for c := 0; c < cols; c++ {
					tbl.WriteString(fmt.Sprintf(`<a:gridCol w="%d"/>`, colW))
				}
				tbl.WriteString(`</a:tblGrid>`)
				for ri, r := range el.Rows {
					tbl.WriteString(fmt.Sprintf(`<a:tr h="%d">`, rowH))
					for c := 0; c < cols; c++ {
						cellTxt := ""
						if c < len(r) {
							cellTxt = r[c]
						}
						txtClr := "1E293B"
						tcPr := `<a:tcPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:tcPr>`
						if ri == 0 {
							txtClr = "FFFFFF"
							tcPr = fmt.Sprintf(`<a:tcPr><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:tcPr>`, hdrHex)
						}
						tbl.WriteString(fmt.Sprintf(`<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ru-RU" sz="1400"><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:rPr><a:t>%s</a:t></a:r></a:p></a:txBody>%s</a:tc>`, txtClr, xmlEsc(cellTxt), tcPr))
					}
					tbl.WriteString(`</a:tr>`)
				}
				tbl.WriteString(`</a:tbl>`)
				spTree.WriteString(fmt.Sprintf(
					`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="%d" name="Table %d"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>`+
						`<p:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></p:xfrm>`+
						`<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">%s</a:graphicData></a:graphic></p:graphicFrame>`,
					shapeId, shapeId, xEmu, yEmu, wEmu, hEmu, tbl.String(),
				))
				continue
			}

			// Text or Shape box (18 prstGeom shapes + SmartArt text fallback)
			shapeId++
			geom := pptxShapeGeom(el.Shape)
			alphaXML := ""
			if el.Opacity > 0 && el.Opacity < 0.999 {
				alphaXML = fmt.Sprintf(`<a:alpha val="%d"/>`, int(math.Round(clampRange(el.Opacity, 0.05, 1)*100000)))
			}
			fillXML := `<a:noFill/>`
			if el.Shape != "line" {
				if hex6 := cleanHex6(el.BgColor); hex6 != "" {
					fillXML = fmt.Sprintf(`<a:solidFill><a:srgbClr val="%s">%s</a:srgbClr></a:solidFill>`, hex6, alphaXML)
				}
			}
			lnXML := ""
			if bHex := cleanHex6(el.BorderColor); bHex != "" {
				wPt := maxFloat(el.BorderWidth, 1)
				lnXML = fmt.Sprintf(`<a:ln w="%d"><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:ln>`, int(math.Round(wPt*12700)), bHex)
			} else if el.Shape == "line" {
				lHex := nonEmpty(cleanHex6(el.BgColor), nonEmpty(cleanHex6(el.Color), "B7472A"))
				lnXML = fmt.Sprintf(`<a:ln w="28575"><a:solidFill><a:srgbClr val="%s">%s</a:srgbClr></a:solidFill></a:ln>`, lHex, alphaXML)
			}
			textHex := nonEmpty(cleanHex6(el.Color), "F8FAFC")
			fontSz := el.FontSize
			if fontSz < 10 {
				fontSz = 20
			}
			algn := "l"
			if el.Align == "center" {
				algn = "ctr"
			} else if el.Align == "right" {
				algn = "r"
			}
			bAttr := boolStr(el.Bold, "1", "0")
			iAttr := boolStr(el.Italic, "1", "0")
			rawText := el.Text
			if rawText == "" && len(el.SmartArtItems) > 0 {
				rawText = strings.Join(el.SmartArtItems, "\n→ ")
			}
			var paras strings.Builder
			for _, ln := range strings.Split(rawText, "\n") {
				paras.WriteString(fmt.Sprintf(
					`<a:p><a:pPr algn="%s"/><a:r><a:rPr lang="ru-RU" sz="%d" b="%s" i="%s"><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:rPr><a:t>%s</a:t></a:r></a:p>`,
					algn, fontSz*100, bAttr, iAttr, textHex, xmlEsc(ln),
				))
			}
			spTree.WriteString(fmt.Sprintf(
				`<p:sp><p:nvSpPr><p:cNvPr id="%d" name="Box %d"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`+
					`<p:spPr><a:xfrm%s><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="%s"><a:avLst/></a:prstGeom>%s%s</p:spPr>`+
					`<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>%s</p:txBody></p:sp>`,
				shapeId, shapeId, rotAttr, xEmu, yEmu, wEmu, hEmu, geom, fillXML, lnXML, paras.String(),
			))
		}

		if req.SlideMaster != nil && (strings.TrimSpace(req.SlideMaster.FooterText) != "" || req.SlideMaster.ShowSlideNumbers) {
			parts := []string{}
			if ft := strings.TrimSpace(req.SlideMaster.FooterText); ft != "" {
				parts = append(parts, ft)
			}
			if req.SlideMaster.ShowSlideNumbers {
				parts = append(parts, fmt.Sprintf("%d / %d", sNum, len(slides)))
			}
			footerTxt := strings.Join(parts, "  ·  ")
			ftColor := "CBD5E1"
			if isLightHex(sl.Background) {
				ftColor = "475569"
			}
			shapeId++
			spTree.WriteString(fmt.Sprintf(
				`<p:sp><p:nvSpPr><p:cNvPr id="%d" name="SlideFooter %d"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`+
					`<p:spPr><a:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`+
					`<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:pPr algn="r"/><a:r><a:rPr lang="ru-RU" sz="1000"><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:rPr><a:t>%s</a:t></a:r></a:p></p:txBody></p:sp>`,
				shapeId, shapeId, int64(0.04*slideW), int64(0.92*slideH), int64(0.92*slideW), int64(0.06*slideH), ftColor, xmlEsc(footerTxt),
			))
		}

		if strings.TrimSpace(sl.Notes) != "" {
			notesIdx++
			nName := fmt.Sprintf("notesSlide%d.xml", notesIdx)
			notesXML := fmt.Sprintf(
				`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
					`<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">`+
					`<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>`+
					`<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:spPr/>`+
					`<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ru-RU"/><a:t>%s</a:t></a:r></a:p></p:txBody></p:sp>`+
					`</p:spTree></p:cSld></p:notes>`,
				xmlEsc(sl.Notes),
			)
			_ = addFile("ppt/notesSlides/"+nName, []byte(notesXML))
			ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/ppt/notesSlides/%s" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`, nName))
			rid := fmt.Sprintf("rId%d", relSeq)
			relSeq++
			slRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/%s"/>`, rid, nName))
		}

		transitionXML := ""
		if (sl.Transition != "" && sl.Transition != "none") || sl.AutoAdvanceSec > 0 {
			advAttr := ""
			if sl.AutoAdvanceSec > 0 {
				advAttr = fmt.Sprintf(` advTm="%d"`, int(math.Round(sl.AutoAdvanceSec*1000)))
			}
			eff := ""
			switch sl.Transition {
			case "fade", "morph", "flash":
				eff = "<p:fade/>"
			case "push", "slide", "flip":
				eff = `<p:push dir="l"/>`
			case "wipe", "blinds":
				eff = `<p:wipe dir="r"/>`
			case "zoom":
				eff = `<p:zoom/>`
			}
			transitionXML = fmt.Sprintf(`<p:transition spd="fast" advClick="1"%s>%s</p:transition>`, advAttr, eff)
		}

		bgHex := nonEmpty(cleanHex6(sl.Background), "0F172A")
		slideXML := fmt.Sprintf(
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
				`<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">`+
				`<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="%s"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`+
				`<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>`+
				`<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`+
				`%s</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>%s</p:sld>`,
			bgHex, spTree.String(), transitionXML,
		)
		if err := addFile(fmt.Sprintf("ppt/slides/slide%d.xml", sNum), []byte(slideXML)); err != nil {
			return nil, err
		}
		if err := addFile(fmt.Sprintf("ppt/slides/_rels/slide%d.xml.rels", sNum), []byte(
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+slRels.String()+`</Relationships>`,
		)); err != nil {
			return nil, err
		}
	}

	var mediaDefaults strings.Builder
	for ext, m := range mediaExts {
		mediaDefaults.WriteString(fmt.Sprintf(`<Default Extension="%s" ContentType="%s"/>`, ext, m))
	}

	contentTypes := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
		`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
		`<Default Extension="xml" ContentType="application/xml"/>` +
		mediaDefaults.String() +
		`<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
		`<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>` +
		`<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>` +
		`<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
		ctOverrides.String() + `</Types>`

	rootRels := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`

	presXML := fmt.Sprintf(
		`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
			`<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">`+
			`<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`+
			`<p:sldIdLst>%s</p:sldIdLst><p:sldSz cx="%d" cy="%d"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
		presSlideList.String(), slideW, slideH,
	)

	presRelsXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>` +
		presRels.String() + `</Relationships>`

	slideMasterXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
		`<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>` +
		`<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
		`<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`

	slideMasterRels := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
		`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`

	slideLayoutXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">` +
		`<p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sldLayout>`

	slideLayoutRels := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`

	themeXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Luma Carbon"><a:themeElements><a:clrScheme name="Carbon"><a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="E2E8F0"/></a:lt2><a:accent1><a:srgbClr val="38BDF8"/></a:accent1><a:accent2><a:srgbClr val="818CF8"/></a:accent2><a:accent3><a:srgbClr val="10B981"/></a:accent3><a:accent4><a:srgbClr val="F59E0B"/></a:accent4><a:accent5><a:srgbClr val="F43F5E"/></a:accent5><a:accent6><a:srgbClr val="A855F7"/></a:accent6><a:hlink><a:srgbClr val="38BDF8"/></a:hlink><a:folHlink><a:srgbClr val="818CF8"/></a:folHlink></a:clrScheme><a:fontScheme name="Carbon"><a:majorFont><a:latin typeface="Segoe UI"/></a:majorFont><a:minorFont><a:latin typeface="Segoe UI"/></a:minorFont></a:fontScheme><a:fmtScheme name="Carbon"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`

	_ = addFile("[Content_Types].xml", []byte(contentTypes))
	_ = addFile("_rels/.rels", []byte(rootRels))
	_ = addFile("ppt/presentation.xml", []byte(presXML))
	_ = addFile("ppt/_rels/presentation.xml.rels", []byte(presRelsXML))
	_ = addFile("ppt/slideMasters/slideMaster1.xml", []byte(slideMasterXML))
	_ = addFile("ppt/slideMasters/_rels/slideMaster1.xml.rels", []byte(slideMasterRels))
	_ = addFile("ppt/slideLayouts/slideLayout1.xml", []byte(slideLayoutXML))
	_ = addFile("ppt/slideLayouts/_rels/slideLayout1.xml.rels", []byte(slideLayoutRels))
	_ = addFile("ppt/theme/theme1.xml", []byte(themeXML))

	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// ==================== BUILD REAL STANDARDS-COMPLIANT .DOCX ====================

var (
	htmlBlockSeqRe = regexp.MustCompile(`(?is)<table[^>]*>.*?</table>|<hr[^>]*>|<img[^>]*>|<(h1|h2|h3|p|li|blockquote|pre|div)[^>]*>.*?</(?:h1|h2|h3|p|li|blockquote|pre|div)>`)
	htmlTableRowRe = regexp.MustCompile(`(?is)<tr[^>]*>(.*?)</tr>`)
	htmlTableCelRe = regexp.MustCompile(`(?is)<(th|td)([^>]*)>(.*?)</(?:th|td)>`)
	htmlImgSrcRe   = regexp.MustCompile(`(?is)src=["']([^"']+)["']`)
	htmlStyleClrRe = regexp.MustCompile(`(?i)(?:^|[;"'\s])color\s*:\s*([^;"']+)`)
	htmlStyleBgRe  = regexp.MustCompile(`(?i)(?:^|[;"'\s])background(?:-color)?\s*:\s*([^;"']+)`)
	htmlInlineTok  = regexp.MustCompile(`(?is)<(/?)(strong|b|em|i|u|s|del|ins|br|span|a|sup)\b([^>]*)>|([^<]+)|<[^>]+>`)
	htmlTagStripRe = regexp.MustCompile(`<[^>]+>`)
)

var htmlHrefAttrRe = regexp.MustCompile(`(?i)\bhref\s*=\s*["']([^"']+)["']`)
var htmlFootnoteAttrRe = regexp.MustCompile(`(?i)\bdata-footnote\s*=\s*["']([^"']*)["']`)

type docxRichCtx struct {
	nextRelID  func() string
	addLinkRel func(rid, url string)
	addFn      func(text string) int
	revSeq     int
}

func docxInlineRuns(rawInner string, baseSz string, forceBold bool) string {
	return docxInlineRunsRich(rawInner, baseSz, forceBold, nil)
}

func docxInlineRunsRich(rawInner string, baseSz string, forceBold bool, rctx *docxRichCtx) string {
	var out strings.Builder
	bold, italic, underline, strike, isIns, isDel := 0, 0, 0, 0, 0, 0
	if forceBold {
		bold = 1
	}
	var colorStack []string
	var bgStack []string
	linkRID := ""
	linkOpen := false
	insOpen := false
	delOpen := false
	supFnText := ""
	supOpen := false
	pushStyle := func(attrs string) {
		c, bg := "", ""
		if m := htmlStyleClrRe.FindStringSubmatch(attrs); len(m) == 2 {
			c = cleanHex6(m[1])
		}
		if m := htmlStyleBgRe.FindStringSubmatch(attrs); len(m) == 2 {
			bg = cleanHex6(m[1])
		}
		colorStack = append(colorStack, c)
		bgStack = append(bgStack, bg)
	}
	curColor := func() string {
		for i := len(colorStack) - 1; i >= 0; i-- {
			if colorStack[i] != "" {
				return colorStack[i]
			}
		}
		return ""
	}
	curBg := func() string {
		for i := len(bgStack) - 1; i >= 0; i-- {
			if bgStack[i] != "" {
				return bgStack[i]
			}
		}
		return ""
	}
	emitText := func(txt string) {
		if txt == "" {
			return
		}
		if supOpen && supFnText != "" {
			return
		}
		var rPr strings.Builder
		rPr.WriteString(fmt.Sprintf(`<w:rPr><w:sz w:val="%s"/>`, baseSz))
		if bold > 0 {
			rPr.WriteString(`<w:b/>`)
		}
		if italic > 0 {
			rPr.WriteString(`<w:i/>`)
		}
		if underline > 0 || linkOpen {
			rPr.WriteString(`<w:u w:val="single"/>`)
		}
		if strike > 0 {
			rPr.WriteString(`<w:strike/>`)
		}
		if clr := curColor(); clr != "" {
			rPr.WriteString(fmt.Sprintf(`<w:color w:val="%s"/>`, clr))
		} else if linkOpen {
			rPr.WriteString(`<w:color w:val="185ABD"/>`)
		} else if isDel > 0 {
			rPr.WriteString(`<w:color w:val="B91C1C"/>`)
		} else if isIns > 0 {
			rPr.WriteString(`<w:color w:val="15803D"/>`)
		}
		if bg := curBg(); bg != "" {
			rPr.WriteString(fmt.Sprintf(`<w:shd w:val="clear" w:fill="%s"/>`, bg))
		}
		rPr.WriteString(`</w:rPr>`)
		if delOpen && rctx != nil {
			out.WriteString(fmt.Sprintf(`<w:r>%s<w:delText xml:space="preserve">%s</w:delText></w:r>`, rPr.String(), xmlEsc(txt)))
		} else {
			out.WriteString(fmt.Sprintf(`<w:r>%s<w:t xml:space="preserve">%s</w:t></w:r>`, rPr.String(), xmlEsc(txt)))
		}
	}
	for _, tok := range htmlInlineTok.FindAllStringSubmatch(rawInner, -1) {
		if tok[4] != "" {
			emitText(html.UnescapeString(tok[4]))
			continue
		}
		tag := strings.ToLower(tok[2])
		if tag == "" {
			continue
		}
		closing := tok[1] == "/"
		if tag == "br" {
			out.WriteString(`<w:r><w:br/></w:r>`)
			continue
		}
		delta := 1
		if closing {
			delta = -1
		}
		switch tag {
		case "strong", "b":
			bold = maxInt(0, bold+delta)
		case "em", "i":
			italic = maxInt(0, italic+delta)
		case "u":
			underline = maxInt(0, underline+delta)
		case "s":
			strike = maxInt(0, strike+delta)
		case "a":
			if !closing && rctx != nil {
				if hm := htmlHrefAttrRe.FindStringSubmatch(tok[3]); len(hm) == 2 {
					href := strings.TrimSpace(html.UnescapeString(hm[1]))
					if strings.HasPrefix(href, "https://") || strings.HasPrefix(href, "http://") || strings.HasPrefix(href, "mailto:") {
						linkRID = rctx.nextRelID()
						rctx.addLinkRel(linkRID, href)
						out.WriteString(fmt.Sprintf(`<w:hyperlink r:id="%s">`, linkRID))
						linkOpen = true
					}
				}
			} else if closing && linkOpen {
				out.WriteString(`</w:hyperlink>`)
				linkOpen = false
				linkRID = ""
			}
		case "sup":
			if !closing && rctx != nil {
				if fm := htmlFootnoteAttrRe.FindStringSubmatch(tok[3]); len(fm) == 2 && strings.TrimSpace(fm[1]) != "" {
					supFnText = html.UnescapeString(strings.TrimSpace(fm[1]))
					supOpen = true
					fnID := rctx.addFn(supFnText)
					out.WriteString(fmt.Sprintf(`<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="%d"/></w:r>`, fnID))
				}
			} else if closing && supOpen {
				supOpen = false
				supFnText = ""
			}
		case "del":
			if !closing {
				isDel++
				if rctx != nil && !delOpen {
					rctx.revSeq++
					out.WriteString(fmt.Sprintf(`<w:del w:id="%d" w:author="Luma Office" w:date="2026-12-29T00:00:00Z">`, rctx.revSeq))
					delOpen = true
				}
			} else {
				isDel = maxInt(0, isDel-1)
				if delOpen && isDel == 0 {
					out.WriteString(`</w:del>`)
					delOpen = false
				}
			}
		case "ins":
			if !closing {
				isIns++
				if rctx != nil && !insOpen {
					rctx.revSeq++
					out.WriteString(fmt.Sprintf(`<w:ins w:id="%d" w:author="Luma Office" w:date="2026-12-29T00:00:00Z">`, rctx.revSeq))
					insOpen = true
				}
			} else {
				isIns = maxInt(0, isIns-1)
				if insOpen && isIns == 0 {
					out.WriteString(`</w:ins>`)
					insOpen = false
				}
			}
		case "span":
			if !closing {
				pushStyle(tok[3])
			} else if len(colorStack) > 0 {
				colorStack = colorStack[:len(colorStack)-1]
				bgStack = bgStack[:len(bgStack)-1]
			}
		}
	}
	if linkOpen {
		out.WriteString(`</w:hyperlink>`)
	}
	if delOpen {
		out.WriteString(`</w:del>`)
	}
	if insOpen {
		out.WriteString(`</w:ins>`)
	}
	return out.String()
}

func docxPageSpec(size, orient, margins string) (w, h, mar int) {
	switch strings.ToUpper(strings.TrimSpace(size)) {
	case "A3":
		w, h = 16838, 23811
	case "A5":
		w, h = 8391, 11906
	case "LETTER":
		w, h = 12240, 15840
	default:
		w, h = 11906, 16838 // A4
	}
	if strings.EqualFold(orient, "landscape") {
		w, h = h, w
	}
	switch strings.ToLower(strings.TrimSpace(margins)) {
	case "narrow":
		mar = 720
	case "wide":
		mar = 1800
	default:
		mar = 1134
	}
	return w, h, mar
}

func buildDOCXBytes(title, docHTML, docText string) ([]byte, error) {
	return buildDOCXBytesFromReq(OfficeExportRequest{Title: title, DocHTML: docHTML, DocText: docText})
}

func buildDOCXBytesFromReq(req OfficeExportRequest) ([]byte, error) {
	var body strings.Builder
	var docRels strings.Builder
	docRels.WriteString(`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`)
	relSeq := 2
	mediaIdx := 0
	mediaFiles := map[string][]byte{}
	mediaExts := map[string]string{}
	extraCT := ""

	var footnoteList []string
	rctx := &docxRichCtx{
		nextRelID: func() string {
			rid := fmt.Sprintf("rId%d", relSeq)
			relSeq++
			return rid
		},
		addLinkRel: func(rid, url string) {
			docRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="%s" TargetMode="External"/>`, rid, xmlEsc(url)))
		},
		addFn: func(text string) int {
			footnoteList = append(footnoteList, text)
			return len(footnoteList)
		},
	}

	firstParaCommentStart := ""
	firstParaCommentEnd := ""
	if len(req.DocComments) > 0 {
		for i := range req.DocComments {
			firstParaCommentStart += fmt.Sprintf(`<w:commentRangeStart w:id="%d"/>`, i)
			firstParaCommentEnd += fmt.Sprintf(`<w:commentRangeEnd w:id="%d"/><w:r><w:commentReference w:id="%d"/></w:r>`, i, i)
		}
	}
	injectedComments := false

	matches := htmlBlockSeqRe.FindAllStringSubmatch(req.DocHTML, -1)
	if len(matches) > 0 {
		for _, m := range matches {
			block := m[0]
			low := strings.ToLower(strings.TrimSpace(block))
			if strings.HasPrefix(low, "<hr") {
				body.WriteString(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`)
				continue
			}
			if strings.HasPrefix(low, "<img") {
				sm := htmlImgSrcRe.FindStringSubmatch(block)
				if len(sm) == 2 && strings.HasPrefix(sm[1], "data:image/") {
					parts := strings.SplitN(sm[1], ",", 2)
					if len(parts) == 2 {
						rawImg, err := base64.StdEncoding.DecodeString(parts[1])
						if err == nil && len(rawImg) > 0 {
							ext := "png"
							mime := "image/png"
							if strings.Contains(parts[0], "jpeg") || strings.Contains(parts[0], "jpg") {
								ext = "jpg"
								mime = "image/jpeg"
							}
							mediaIdx++
							mName := fmt.Sprintf("image%d.%s", mediaIdx, ext)
							mediaFiles["word/media/"+mName] = rawImg
							mediaExts[ext] = mime
							rid := rctx.nextRelID()
							docRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/%s"/>`, rid, mName))
							cx, cy := int64(4572000), int64(2857500) // ~5in x 3.1in
							body.WriteString(fmt.Sprintf(
								`<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">`+
									`<wp:extent cx="%d" cy="%d"/><wp:docPr id="%d" name="Image %d"/>`+
									`<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`+
									`<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`+
									`<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">`+
									`<pic:nvPicPr><pic:cNvPr id="%d" name="%s"/><pic:cNvPicPr/></pic:nvPicPr>`+
									`<pic:blipFill><a:blip r:embed="%s"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`+
									`<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`+
									`</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
								cx, cy, mediaIdx, mediaIdx, mediaIdx, mName, rid, cx, cy,
							))
						}
					}
				}
				continue
			}
			if strings.HasPrefix(low, "<table") {
				rows := htmlTableRowRe.FindAllStringSubmatch(block, -1)
				if len(rows) > 0 {
					body.WriteString(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>` +
						`<w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/>` +
						`<w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/>` +
						`<w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>` +
						`</w:tblBorders></w:tblPr>`)
					for _, rm := range rows {
						cells := htmlTableCelRe.FindAllStringSubmatch(rm[1], -1)
						if len(cells) == 0 {
							continue
						}
						body.WriteString(`<w:tr>`)
						for _, cm := range cells {
							isTh := strings.EqualFold(cm[1], "th")
							bgHex := ""
							if bm := htmlStyleBgRe.FindStringSubmatch(cm[2]); len(bm) == 2 {
								bgHex = cleanHex6(bm[1])
							} else if isTh {
								bgHex = "E2E8F0"
							}
							shd := ""
							if bgHex != "" {
								shd = fmt.Sprintf(`<w:shd w:val="clear" w:fill="%s"/>`, bgHex)
							}
							runs := docxInlineRunsRich(cm[3], "20", isTh, rctx)
							body.WriteString(fmt.Sprintf(`<w:tc><w:tcPr>%s</w:tcPr><w:p>%s</w:p></w:tc>`, shd, runs))
						}
						body.WriteString(`</w:tr>`)
					}
					body.WriteString(`</w:tbl>`)
				}
				continue
			}

			tag := strings.ToLower(m[1])
			closeIdx := strings.LastIndex(block, "</")
			openEnd := strings.Index(block, ">")
			if openEnd < 0 || closeIdx <= openEnd {
				continue
			}
			rawInner := block[openEnd+1 : closeIdx]
			if strings.TrimSpace(html.UnescapeString(htmlTagStripRe.ReplaceAllString(rawInner, ""))) == "" && !strings.Contains(strings.ToLower(rawInner), "<br") {
				continue
			}
			pPr, sz, forceBold := "", "22", false
			switch tag {
			case "h1":
				pPr, sz, forceBold = `<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>`, "36", true
			case "h2":
				pPr, sz, forceBold = `<w:pPr><w:pStyle w:val="Heading2"/></w:pPr>`, "30", true
			case "h3":
				pPr, sz, forceBold = `<w:pPr><w:pStyle w:val="Heading3"/></w:pPr>`, "26", true
			case "li":
				rawInner = "• " + rawInner
			case "blockquote":
				pPr = `<w:pPr><w:ind w:left="480"/></w:pPr>`
			case "pre":
				pPr, sz = `<w:pPr><w:shd w:val="clear" w:fill="F1F5F9"/></w:pPr>`, "18"
			}
			runs := docxInlineRunsRich(rawInner, sz, forceBold, rctx)
			cs, ce := "", ""
			if !injectedComments && firstParaCommentStart != "" {
				cs, ce = firstParaCommentStart, firstParaCommentEnd
				injectedComments = true
			}
			body.WriteString(fmt.Sprintf(`<w:p>%s%s%s%s</w:p>`, pPr, cs, runs, ce))
		}
	} else {
		plain := strings.TrimSpace(req.DocText)
		if plain == "" {
			plain = html.UnescapeString(htmlTagStripRe.ReplaceAllString(req.DocHTML, "\n"))
		}
		for _, ln := range strings.Split(plain, "\n") {
			t := strings.TrimSpace(ln)
			if t == "" {
				continue
			}
			cs, ce := "", ""
			if !injectedComments && firstParaCommentStart != "" {
				cs, ce = firstParaCommentStart, firstParaCommentEnd
				injectedComments = true
			}
			body.WriteString(fmt.Sprintf(`<w:p>%s<w:r><w:t xml:space="preserve">%s</w:t></w:r>%s</w:p>`, cs, xmlEsc(t), ce))
		}
	}
	if len(footnoteList) == 0 && len(req.Footnotes) > 0 {
		for _, fn := range req.Footnotes {
			if strings.TrimSpace(fn) != "" {
				fnID := rctx.addFn(strings.TrimSpace(fn))
				body.WriteString(fmt.Sprintf(`<w:p><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="%d"/></w:r></w:p>`, fnID))
			}
		}
	}
	if body.Len() == 0 {
		body.WriteString(fmt.Sprintf(`<w:p>%s<w:r><w:t>%s</w:t></w:r>%s</w:p>`, firstParaCommentStart, xmlEsc(req.Title), firstParaCommentEnd))
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	addBytes := func(name string, content []byte) error {
		w, err := zw.Create(name)
		if err != nil {
			return err
		}
		_, err = w.Write(content)
		return err
	}
	add := func(name, content string) error { return addBytes(name, []byte(content)) }

	sectExtra := ""
	if strings.TrimSpace(req.HeaderText) != "" || strings.TrimSpace(req.Watermark) != "" {
		rid := rctx.nextRelID()
		docRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`, rid))
		extraCT += `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>`
		sectExtra += fmt.Sprintf(`<w:headerReference w:type="default" r:id="%s"/>`, rid)
		hdrTxt := strings.TrimSpace(req.HeaderText)
		if strings.TrimSpace(req.Watermark) != "" {
			if hdrTxt != "" {
				hdrTxt += " · "
			}
			hdrTxt += "[" + strings.TrimSpace(req.Watermark) + "]"
		}
		_ = add("word/header1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t>`+xmlEsc(hdrTxt)+`</w:t></w:r></w:p></w:hdr>`)
	}
	if strings.TrimSpace(req.FooterText) != "" {
		rid := rctx.nextRelID()
		docRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`, rid))
		extraCT += `<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`
		sectExtra += fmt.Sprintf(`<w:footerReference w:type="default" r:id="%s"/>`, rid)
		_ = add("word/footer1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t>`+xmlEsc(req.FooterText)+`</w:t></w:r></w:p></w:ftr>`)
	}
	if len(req.DocComments) > 0 {
		rid := rctx.nextRelID()
		docRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>`, rid))
		extraCT += `<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>`
		var cXML strings.Builder
		for i, c := range req.DocComments {
			bodyTxt := c.Text
			if c.Resolved {
				bodyTxt += " [Решено]"
			}
			for _, rep := range c.Replies {
				bodyTxt += fmt.Sprintf(" | %s: %s", nonEmpty(rep.Author, "Ответ"), rep.Text)
			}
			cXML.WriteString(fmt.Sprintf(`<w:comment w:id="%d" w:author="%s"><w:p><w:r><w:t xml:space="preserve">%s</w:t></w:r></w:p></w:comment>`, i, xmlEsc(nonEmpty(c.Author, "Пользователь")), xmlEsc(bodyTxt)))
		}
		_ = add("word/comments.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`+cXML.String()+`</w:comments>`)
	}
	if len(footnoteList) > 0 {
		rid := rctx.nextRelID()
		docRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>`, rid))
		extraCT += `<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>`
		var fnXML strings.Builder
		fnXML.WriteString(`<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>`)
		fnXML.WriteString(`<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>`)
		for i, txt := range footnoteList {
			fnXML.WriteString(fmt.Sprintf(`<w:footnote w:id="%d"><w:p><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> %s</w:t></w:r></w:p></w:footnote>`, i+1, xmlEsc(txt)))
		}
		_ = add("word/footnotes.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`+fnXML.String()+`</w:footnotes>`)
	}
	for mPath, mBytes := range mediaFiles {
		_ = addBytes(mPath, mBytes)
	}
	var mediaCT strings.Builder
	for ext, mime := range mediaExts {
		mediaCT.WriteString(fmt.Sprintf(`<Default Extension="%s" ContentType="%s"/>`, ext, mime))
	}

	pw, ph, mar := docxPageSpec(req.PageSize, req.Orientation, req.Margins)
	orientAttr := ""
	if strings.EqualFold(req.Orientation, "landscape") {
		orientAttr = ` w:orient="landscape"`
	}
	sectPr := fmt.Sprintf(`<w:sectPr>%s<w:pgSz w:w="%d" w:h="%d"%s/><w:pgMar w:top="%d" w:right="%d" w:bottom="%d" w:left="%d" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`,
		sectExtra, pw, ph, orientAttr, mar, mar, mar, mar)

	_ = add("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
		`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`+
		`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`+
		`<Default Extension="xml" ContentType="application/xml"/>`+mediaCT.String()+
		`<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>`+
		`<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`+extraCT+`</Types>`)
	_ = add("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
	_ = add("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+docRels.String()+`</Relationships>`)
	_ = add("word/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`+
		`<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>`+
		`<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>`+
		`<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style></w:styles>`)
	_ = add("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>`+body.String()+sectPr+`</w:body></w:document>`)

	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// ==================== BUILD REAL STANDARDS-COMPLIANT MULTI-SHEET .XLSX ====================

var strictExcelNumRe = regexp.MustCompile(`^-?(?:0|[1-9]\d*)(?:\.\d+)?$`)

func isStrictExcelNumber(s string) bool {
	norm := strings.ReplaceAll(strings.TrimSpace(s), ",", ".")
	return strictExcelNumRe.MatchString(norm)
}

var ruFormulaToEN = map[string]string{
	"СУММ": "SUM", "СУММЕСЛИ": "SUMIF", "СУММЕСЛИМН": "SUMIFS", "СУММПРОИЗВ": "SUMPRODUCT",
	"СРЗНАЧ": "AVERAGE", "СРЗНАЧЕСЛИ": "AVERAGEIF", "СРЗНАЧЕСЛИМН": "AVERAGEIFS",
	"СЧЁТ": "COUNT", "СЧЕТ": "COUNT", "СЧЁТЗ": "COUNTA", "СЧЕТЗ": "COUNTA",
	"СЧЁТЕСЛИ": "COUNTIF", "СЧЕТЕСЛИ": "COUNTIF", "СЧЁТЕСЛИМН": "COUNTIFS", "СЧЕТЕСЛИМН": "COUNTIFS",
	"МИН": "MIN", "МАКС": "MAX", "МЕДИАНА": "MEDIAN", "МОДА": "MODE",
	"ЕСЛИ": "IF", "ЕСЛИМН": "IFS", "ЕСЛИОШИБКА": "IFERROR", "ЕСЛИНД": "IFNA",
	"И": "AND", "ИЛИ": "OR", "НЕ": "NOT", "ИСТИНА": "TRUE", "ЛОЖЬ": "FALSE",
	"ВПР": "VLOOKUP", "ГПР": "HLOOKUP", "ПРОСМОТРX": "XLOOKUP", "ПРОСМОТРХ": "XLOOKUP",
	"ПОИСКПОЗX": "XMATCH", "ПОИСКПОЗ": "MATCH", "ИНДЕКС": "INDEX",
	"ФИЛЬТР": "FILTER", "УНИК": "UNIQUE", "СОРТ": "SORT", "СОРТПО": "SORTBY", "СОРТ_ПО": "SORTBY",
	"ПОСЛЕД": "SEQUENCE", "ПУСТЬ": "LET", "ЛЯМБДА": "LAMBDA",
	"АГРЕГАТ": "AGGREGATE", "ПРОМЕЖУТОЧНЫЕ.ИТОГИ": "SUBTOTAL",
	"ДВССЫЛ": "INDIRECT", "СМЕЩ": "OFFSET", "ОБЪЕДИНИТЬ": "TEXTJOIN", "СЦЕПИТЬ": "CONCAT",
	"ОКРУГЛ": "ROUND", "ОКРУГЛВВЕРХ": "ROUNDUP", "ОКРУГЛВНИЗ": "ROUNDDOWN", "ЦЕЛОЕ": "INT",
	"КОРЕНЬ": "SQRT", "СТЕПЕНЬ": "POWER", "ОСТАТ": "MOD", "ПЛТ": "PMT", "БС": "FV", "ПС": "PV", "ЧПС": "NPV",
	"ЛЕВСИМВ": "LEFT", "ПРАВСИМВ": "RIGHT", "ПСТР": "MID", "ДЛСТР": "LEN", "СЖПРОБЕЛЫ": "TRIM",
	"ПРОПИСН": "UPPER", "СТРОЧН": "LOWER", "ПРОПНАЧ": "PROPER", "СЕГОДНЯ": "TODAY", "ТДАТА": "NOW",
}

func normalizeFormulaToEN(expr string) string {
	expr = strings.TrimPrefix(strings.TrimSpace(expr), "=")
	var out strings.Builder
	inQ := false
	runes := []rune(expr)
	for i := 0; i < len(runes); {
		ch := runes[i]
		if ch == '"' {
			inQ = !inQ
			out.WriteRune(ch)
			i++
			continue
		}
		if inQ {
			out.WriteRune(ch)
			i++
			continue
		}
		if ch == ';' {
			out.WriteByte(',')
			i++
			continue
		}
		if unicode.IsLetter(ch) || ch == '_' {
			j := i
			for j < len(runes) && (unicode.IsLetter(runes[j]) || unicode.IsDigit(runes[j]) || runes[j] == '_' || runes[j] == '.') {
				j++
			}
			word := string(runes[i:j])
			up := strings.ToUpper(word)
			if en, ok := ruFormulaToEN[up]; ok {
				out.WriteString(en)
			} else {
				out.WriteString(word)
			}
			i = j
			continue
		}
		out.WriteRune(ch)
		i++
	}
	return out.String()
}

type xlsxStylePool struct {
	fontIdx   map[string]int
	fonts     []string
	fillIdx   map[string]int
	fills     []string
	borderIdx map[string]int
	borders   []string
	xfIdx     map[string]int
	xfs       []string
}

func newXLSXStylePool() *xlsxStylePool {
	p := &xlsxStylePool{
		fontIdx:   map[string]int{},
		fillIdx:   map[string]int{},
		borderIdx: map[string]int{},
		xfIdx:     map[string]int{},
	}
	p.fonts = append(p.fonts, `<font><sz val="11"/><name val="Calibri"/></font>`)
	p.fontIdx["base"] = 0
	p.fills = append(p.fills, `<fill><patternFill patternType="none"/></fill>`, `<fill><patternFill patternType="gray125"/></fill>`)
	p.fillIdx["none"] = 0
	p.borders = append(p.borders, `<border><left/><right/><top/><bottom/><diagonal/></border>`)
	p.borderIdx["none"] = 0
	p.xfs = append(p.xfs, `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`)
	p.xfIdx["0|0|0|0||0"] = 0
	return p
}

func (p *xlsxStylePool) styleID(m CellMeta) int {
	// numFmtId
	nf := 0
	switch m.Format {
	case "text":
		nf = 49
	case "number":
		nf = 2
	case "currency":
		nf = 164
	case "usd":
		nf = 165
	case "eur":
		nf = 166
	case "percent":
		nf = 10
	case "date":
		nf = 14
	}
	// font
	fColor := cleanHex6(m.Color)
	fSz := m.FontSize
	if fSz < 8 || fSz > 72 {
		fSz = 11
	}
	fName := nonEmpty(m.FontFamily, "Calibri")
	fKey := fmt.Sprintf("%t|%t|%t|%t|%s|%d|%s", m.Bold, m.Italic, m.Underline, m.Strike, fColor, fSz, fName)
	fid, ok := p.fontIdx[fKey]
	if !ok {
		var fb strings.Builder
		fb.WriteString(`<font>`)
		if m.Bold {
			fb.WriteString(`<b/>`)
		}
		if m.Italic {
			fb.WriteString(`<i/>`)
		}
		if m.Underline {
			fb.WriteString(`<u/>`)
		}
		if m.Strike {
			fb.WriteString(`<strike/>`)
		}
		fb.WriteString(fmt.Sprintf(`<sz val="%d"/>`, fSz))
		if fColor != "" {
			fb.WriteString(fmt.Sprintf(`<color rgb="FF%s"/>`, fColor))
		}
		fb.WriteString(fmt.Sprintf(`<name val="%s"/></font>`, xmlEsc(fName)))
		fid = len(p.fonts)
		p.fonts = append(p.fonts, fb.String())
		p.fontIdx[fKey] = fid
	}
	// fill
	bgHex := cleanHex6(m.Bg)
	fillID := 0
	if bgHex != "" && bgHex != "FFFFFF" {
		if id, exists := p.fillIdx[bgHex]; exists {
			fillID = id
		} else {
			fillID = len(p.fills)
			p.fills = append(p.fills, fmt.Sprintf(`<fill><patternFill patternType="solid"><fgColor rgb="FF%s"/><bgColor indexed="64"/></patternFill></fill>`, bgHex))
			p.fillIdx[bgHex] = fillID
		}
	}
	// border
	bKey := m.Border
	if bKey == "" {
		bKey = "none"
	}
	bid, ok := p.borderIdx[bKey]
	if !ok {
		var bb string
		switch bKey {
		case "all", "thin", "outer":
			bb = `<border><left style="thin"><color rgb="FF94A3B8"/></left><right style="thin"><color rgb="FF94A3B8"/></right><top style="thin"><color rgb="FF94A3B8"/></top><bottom style="thin"><color rgb="FF94A3B8"/></bottom><diagonal/></border>`
		case "thick":
			bb = `<border><left style="medium"><color rgb="FF1E293B"/></left><right style="medium"><color rgb="FF1E293B"/></right><top style="medium"><color rgb="FF1E293B"/></top><bottom style="medium"><color rgb="FF1E293B"/></bottom><diagonal/></border>`
		case "bottom":
			bb = `<border><left/><right/><top/><bottom style="thin"><color rgb="FF1E293B"/></bottom><diagonal/></border>`
		default:
			bb = p.borders[0]
		}
		bid = len(p.borders)
		p.borders = append(p.borders, bb)
		p.borderIdx[bKey] = bid
	}
	wrap := 0
	if m.Wrap {
		wrap = 1
	}
	xKey := fmt.Sprintf("%d|%d|%d|%d|%s|%d", nf, fid, fillID, bid, m.Align, wrap)
	if id, exists := p.xfIdx[xKey]; exists {
		return id
	}
	alignXML := ""
	if m.Align != "" || wrap == 1 {
		hAttr := ""
		if m.Align == "left" || m.Align == "center" || m.Align == "right" {
			hAttr = fmt.Sprintf(` horizontal="%s"`, m.Align)
		}
		wAttr := ""
		if wrap == 1 {
			wAttr = ` wrapText="1"`
		}
		alignXML = fmt.Sprintf(`<alignment%s%s/>`, hAttr, wAttr)
	}
	applyAlign := ""
	if alignXML != "" {
		applyAlign = ` applyAlignment="1"`
	}
	xf := fmt.Sprintf(`<xf numFmtId="%d" fontId="%d" fillId="%d" borderId="%d" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"%s>%s</xf>`, nf, fid, fillID, bid, applyAlign, alignXML)
	id := len(p.xfs)
	p.xfs = append(p.xfs, xf)
	p.xfIdx[xKey] = id
	return id
}

func (p *xlsxStylePool) xml() string {
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
		`<numFmts count="3">` +
		`<numFmt numFmtId="164" formatCode="#,##0.00&quot; ₽&quot;"/>` +
		`<numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00"/>` +
		`<numFmt numFmtId="166" formatCode="#,##0.00&quot; €&quot;"/>` +
		`</numFmts>` +
		fmt.Sprintf(`<fonts count="%d">%s</fonts>`, len(p.fonts), strings.Join(p.fonts, "")) +
		fmt.Sprintf(`<fills count="%d">%s</fills>`, len(p.fills), strings.Join(p.fills, "")) +
		fmt.Sprintf(`<borders count="%d">%s</borders>`, len(p.borders), strings.Join(p.borders, "")) +
		`<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
		fmt.Sprintf(`<cellXfs count="%d">%s</cellXfs>`, len(p.xfs), strings.Join(p.xfs, "")) +
		`</styleSheet>`
}

func buildXLSXChartXML(sheetName string, ch OfficeExcelChart) string {
	quotedSheet := "'" + strings.ReplaceAll(sheetName, "'", "''") + "'"
	sr := maxInt(1, ch.StartRow)
	er := maxInt(sr+1, ch.EndRow)
	lblCol := colIndexToLetters(maxInt(0, ch.LabelCol))
	seriesCols := ch.SeriesCols
	if len(seriesCols) == 0 {
		seriesCols = []int{maxInt(0, ch.ValueCol)}
	}
	catRef := fmt.Sprintf("%s!$%s$%d:$%s$%d", quotedSheet, lblCol, sr, lblCol, er)
	var sers strings.Builder
	for si, sc := range seriesCols {
		vc := colIndexToLetters(maxInt(0, sc))
		valRef := fmt.Sprintf("%s!$%s$%d:$%s$%d", quotedSheet, vc, sr, vc, er)
		if ch.Type == "scatter" {
			sers.WriteString(fmt.Sprintf(
				`<c:ser><c:idx val="%d"/><c:order val="%d"/><c:tx><c:v>Ряд %d</c:v></c:tx>`+
					`<c:xVal><c:numRef><c:f>%s</c:f></c:numRef></c:xVal>`+
					`<c:yVal><c:numRef><c:f>%s</c:f></c:numRef></c:yVal></c:ser>`,
				si, si, si+1, catRef, valRef,
			))
		} else {
			sers.WriteString(fmt.Sprintf(
				`<c:ser><c:idx val="%d"/><c:order val="%d"/><c:tx><c:v>Ряд %d</c:v></c:tx>`+
					`<c:cat><c:strRef><c:f>%s</c:f></c:strRef></c:cat>`+
					`<c:val><c:numRef><c:f>%s</c:f></c:numRef></c:val></c:ser>`,
				si, si, si+1, catRef, valRef,
			))
		}
	}
	axes := `<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx>` +
		`<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>`
	var plot string
	switch ch.Type {
	case "pie":
		plot = `<c:pieChart><c:varyColors val="1"/>` + sers.String() + `</c:pieChart>`
	case "donut":
		plot = `<c:doughnutChart><c:varyColors val="1"/>` + sers.String() + `<c:holeSize val="50"/></c:doughnutChart>`
	case "line":
		plot = `<c:lineChart><c:grouping val="standard"/>` + sers.String() + `<c:axId val="1"/><c:axId val="2"/></c:lineChart>` + axes
	case "area":
		plot = `<c:areaChart><c:grouping val="standard"/>` + sers.String() + `<c:axId val="1"/><c:axId val="2"/></c:areaChart>` + axes
	case "scatter":
		plot = `<c:scatterChart><c:scatterStyle val="lineMarker"/>` + sers.String() + `<c:axId val="1"/><c:axId val="2"/></c:scatterChart>` +
			`<c:valAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:valAx>` +
			`<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>`
	case "radar":
		plot = `<c:radarChart><c:radarStyle val="marker"/>` + sers.String() + `<c:axId val="1"/><c:axId val="2"/></c:radarChart>` + axes
	case "hbar":
		plot = `<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/>` + sers.String() + `<c:axId val="1"/><c:axId val="2"/></c:barChart>` + axes
	default:
		plot = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>` + sers.String() + `<c:axId val="1"/><c:axId val="2"/></c:barChart>` + axes
	}
	titleXML := ""
	if strings.TrimSpace(ch.Title) != "" {
		titleXML = fmt.Sprintf(`<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ru-RU"/><a:t>%s</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`, xmlEsc(ch.Title))
	}
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
		`<c:chart>` + titleXML + `<c:plotArea><c:layout/>` + plot + `</c:plotArea>` +
		`<c:legend><c:legendPos val="b"/></c:legend></c:chart></c:chartSpace>`
}

func buildXLSXBytes(sheets []OfficeSheet) ([]byte, error) {
	if len(sheets) == 0 {
		sheets = []OfficeSheet{{Name: "Лист 1", Cells: map[string]string{"A1": "Luma Sheets 2.4.0"}, Rows: 20, Cols: 10}}
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	add := func(name, content string) error {
		w, err := zw.Create(name)
		if err != nil {
			return err
		}
		_, err = w.Write([]byte(content))
		return err
	}

	styles := newXLSXStylePool()
	var ctOverrides strings.Builder
	var wbSheets strings.Builder
	var wbRels strings.Builder
	allDefinedNames := map[string]string{}
	chartSeq := 0
	drawingSeq := 0
	commentSeq := 0

	for idx, sh := range sheets {
		sNum := idx + 1
		name := nonEmpty(sh.Name, fmt.Sprintf("Лист %d", sNum))
		ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`, sNum))
		wbSheets.WriteString(fmt.Sprintf(`<sheet name="%s" sheetId="%d" r:id="rId%d"/>`, xmlEsc(name), sNum, sNum))
		wbRels.WriteString(fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>`, sNum, sNum))
		for k, v := range sh.DefinedNames {
			if strings.TrimSpace(k) != "" && strings.TrimSpace(v) != "" {
				allDefinedNames[k] = v
			}
		}

		// Row outline levels
		groupLevels := map[int]int{}
		hiddenRows := map[int]bool{}
		for _, g := range sh.RowGroups {
			for r := g.Start; r <= g.End; r++ {
				groupLevels[r+1]++
				if g.Collapsed {
					hiddenRows[r+1] = true
				}
			}
		}

		// Group cells by row number
		byRow := map[int][]struct {
			col int
			ref string
			val string
		}{}
		seen := map[string]bool{}
		for ref, val := range sh.Cells {
			if strings.TrimSpace(val) == "" {
				continue
			}
			uRef := strings.ToUpper(ref)
			cIdx, rIdx := parseCellCoord(uRef)
			if rIdx < 1 || cIdx < 0 {
				continue
			}
			seen[uRef] = true
			byRow[rIdx] = append(byRow[rIdx], struct {
				col int
				ref string
				val string
			}{col: cIdx, ref: uRef, val: val})
		}
		for ref := range sh.Styles {
			uRef := strings.ToUpper(ref)
			if seen[uRef] {
				continue
			}
			cIdx, rIdx := parseCellCoord(uRef)
			if rIdx < 1 || cIdx < 0 {
				continue
			}
			byRow[rIdx] = append(byRow[rIdx], struct {
				col int
				ref string
				val string
			}{col: cIdx, ref: uRef, val: ""})
		}
		for r := range groupLevels {
			if _, ok := byRow[r]; !ok {
				byRow[r] = nil
			}
		}
		for r0, px := range sh.RowHeights {
			if px > 0 && r0 >= 0 {
				r1 := r0 + 1
				if _, ok := byRow[r1]; !ok {
					byRow[r1] = nil
				}
			}
		}
		var rowNums []int
		for r := range byRow {
			rowNums = append(rowNums, r)
		}
		sort.Ints(rowNums)

		var sheetData strings.Builder
		for _, r := range rowNums {
			cells := byRow[r]
			sort.Slice(cells, func(i, j int) bool { return cells[i].col < cells[j].col })
			rAttrs := fmt.Sprintf(`r="%d"`, r)
			if px := sh.RowHeights[r-1]; px > 0 {
				rAttrs += fmt.Sprintf(` ht="%.2f" customHeight="1"`, maxFloat(12, float64(px)*0.75))
			}
			if lvl := groupLevels[r]; lvl > 0 {
				rAttrs += fmt.Sprintf(` outlineLevel="%d"`, minInt(lvl, 7))
			}
			if hiddenRows[r] {
				rAttrs += ` hidden="1"`
			}
			sheetData.WriteString(`<row ` + rAttrs + `>`)
			for _, c := range cells {
				meta := sh.Styles[c.ref]
				sid := styles.styleID(meta)
				if strings.HasPrefix(c.val, "=") {
					sheetData.WriteString(fmt.Sprintf(`<c r="%s" s="%d"><f>%s</f></c>`, c.ref, sid, xmlEsc(normalizeFormulaToEN(c.val))))
				} else if c.val == "" {
					sheetData.WriteString(fmt.Sprintf(`<c r="%s" s="%d"/>`, c.ref, sid))
				} else if meta.Format != "text" && isStrictExcelNumber(c.val) {
					sheetData.WriteString(fmt.Sprintf(`<c r="%s" s="%d"><v>%s</v></c>`, c.ref, sid, strings.ReplaceAll(strings.TrimSpace(c.val), ",", ".")))
				} else {
					sheetData.WriteString(fmt.Sprintf(`<c r="%s" s="%d" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>`, c.ref, sid, xmlEsc(c.val)))
				}
			}
			sheetData.WriteString(`</row>`)
		}

		// Freeze panes
		fr := sh.FreezeRows
		fc := sh.FreezeCols
		if fr == 0 && sh.FreezeHeader {
			fr = 1
		}
		if fc == 0 && sh.FreezeFirstCol {
			fc = 1
		}
		sheetPrXML := ""
		if tc := cleanHex6(sh.TabColor); tc != "" {
			sheetPrXML = fmt.Sprintf(`<sheetPr><tabColor rgb="FF%s"/></sheetPr>`, tc)
		}
		sheetViews := ""
		if fr > 0 || fc > 0 {
			topLeft := fmt.Sprintf("%s%d", colIndexToLetters(fc), fr+1)
			sheetViews = fmt.Sprintf(`<sheetViews><sheetView workbookViewId="0"><pane xSplit="%d" ySplit="%d" topLeftCell="%s" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`, fc, fr, topLeft)
		}

		// Column widths
		colsXML := ""
		if len(sh.ColWidths) > 0 {
			var cKeys []int
			for k := range sh.ColWidths {
				cKeys = append(cKeys, k)
			}
			sort.Ints(cKeys)
			var cb strings.Builder
			cb.WriteString(`<cols>`)
			for _, ci := range cKeys {
				px := sh.ColWidths[ci]
				if px > 0 {
					wCh := maxFloat(4, float64(px)/7.0)
					cb.WriteString(fmt.Sprintf(`<col min="%d" max="%d" width="%.2f" customWidth="1"/>`, ci+1, ci+1, wCh))
				}
			}
			cb.WriteString(`</cols>`)
			colsXML = cb.String()
		}

		// Merged cells
		mergeXML := ""
		if len(sh.Merges) > 0 {
			var mb strings.Builder
			mb.WriteString(fmt.Sprintf(`<mergeCells count="%d">`, len(sh.Merges)))
			for _, mr := range sh.Merges {
				mb.WriteString(fmt.Sprintf(`<mergeCell ref="%s"/>`, xmlEsc(mr)))
			}
			mb.WriteString(`</mergeCells>`)
			mergeXML = mb.String()
		}

		// Sheet rels (comments & drawings)
		var shRels strings.Builder
		relID := 1
		extraSheetTags := ""

		// Data validations (dropdown lists)
		type valEntry struct {
			ref  string
			list []string
		}
		var vals []valEntry
		for ref, meta := range sh.Styles {
			if len(meta.ValidationList) > 0 {
				vals = append(vals, valEntry{ref: strings.ToUpper(ref), list: meta.ValidationList})
			}
		}
		sort.Slice(vals, func(i, j int) bool { return vals[i].ref < vals[j].ref })
		if len(vals) > 0 {
			var vb strings.Builder
			vb.WriteString(fmt.Sprintf(`<dataValidations count="%d">`, len(vals)))
			for _, v := range vals {
				joined := strings.Join(v.list, ",")
				joined = strings.ReplaceAll(joined, `"`, "")
				vb.WriteString(fmt.Sprintf(`<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" showDropDown="0" sqref="%s"><formula1>&quot;%s&quot;</formula1></dataValidation>`, xmlEsc(v.ref), xmlEsc(joined)))
			}
			vb.WriteString(`</dataValidations>`)
			extraSheetTags += vb.String()
		}

		// Comments
		type noteEntry struct{ ref, text string }
		var notes []noteEntry
		for ref, meta := range sh.Styles {
			if strings.TrimSpace(meta.Note) != "" {
				notes = append(notes, noteEntry{ref: strings.ToUpper(ref), text: meta.Note})
			}
		}
		sort.Slice(notes, func(i, j int) bool { return notes[i].ref < notes[j].ref })
		if len(notes) > 0 {
			commentSeq++
			cName := fmt.Sprintf("comments%d.xml", commentSeq)
			var cb strings.Builder
			for _, n := range notes {
				cb.WriteString(fmt.Sprintf(`<comment ref="%s" authorId="0"><text><r><t xml:space="preserve">%s</t></r></text></comment>`, n.ref, xmlEsc(n.text)))
			}
			_ = add("xl/"+cName, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>Luma Office</author></authors><commentList>`+cb.String()+`</commentList></comments>`)
			ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/xl/%s" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`, cName))
			shRels.WriteString(fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../%s"/>`, relID, cName))
			relID++
		}

		// Native editable charts via drawing
		if len(sh.Charts) > 0 {
			drawingSeq++
			dName := fmt.Sprintf("drawing%d.xml", drawingSeq)
			var drawAnchors strings.Builder
			var drawRels strings.Builder
			for ci, ch := range sh.Charts {
				chartSeq++
				chName := fmt.Sprintf("chart%d.xml", chartSeq)
				_ = add("xl/charts/"+chName, buildXLSXChartXML(name, ch))
				ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/xl/charts/%s" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`, chName))
				drawRels.WriteString(fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/%s"/>`, ci+1, chName))
				fromCol := 1 + (ci%2)*7
				fromRow := 1 + (ci/2)*16
				drawAnchors.WriteString(fmt.Sprintf(
					`<xdr:twoCellAnchor><xdr:from><xdr:col>%d</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>%d</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`+
						`<xdr:to><xdr:col>%d</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>%d</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`+
						`<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="%d" name="Chart %d"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>`+
						`<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>`+
						`<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">`+
						`<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId%d"/>`+
						`</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`,
					fromCol, fromRow, fromCol+6, fromRow+14, ci+2, ci+1, ci+1,
				))
			}
			_ = add("xl/drawings/"+dName, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`+drawAnchors.String()+`</xdr:wsDr>`)
			_ = add("xl/drawings/_rels/"+dName+".rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+drawRels.String()+`</Relationships>`)
			ctOverrides.WriteString(fmt.Sprintf(`<Override PartName="/xl/drawings/%s" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`, dName))
			drRid := fmt.Sprintf("rId%d", relID)
			relID++
			shRels.WriteString(fmt.Sprintf(`<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/%s"/>`, drRid, dName))
			extraSheetTags += fmt.Sprintf(`<drawing r:id="%s"/>`, drRid)
		}

		if shRels.Len() > 0 {
			_ = add(fmt.Sprintf("xl/worksheets/_rels/sheet%d.xml.rels", sNum), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+shRels.String()+`</Relationships>`)
		}

		sheetXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
			sheetPrXML + sheetViews + colsXML + `<sheetData>` + sheetData.String() + `</sheetData>` + mergeXML + extraSheetTags + `</worksheet>`
		_ = add(fmt.Sprintf("xl/worksheets/sheet%d.xml", sNum), sheetXML)
	}

	wbRels.WriteString(fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`, len(sheets)+1))
	ctOverrides.WriteString(`<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`)

	defNamesXML := ""
	if len(allDefinedNames) > 0 {
		var dKeys []string
		for k := range allDefinedNames {
			dKeys = append(dKeys, k)
		}
		sort.Strings(dKeys)
		var db strings.Builder
		db.WriteString(`<definedNames>`)
		for _, k := range dKeys {
			db.WriteString(fmt.Sprintf(`<definedName name="%s">%s</definedName>`, xmlEsc(k), xmlEsc(allDefinedNames[k])))
		}
		db.WriteString(`</definedNames>`)
		defNamesXML = db.String()
	}

	_ = add("xl/styles.xml", styles.xml())
	_ = add("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`+
		`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`+
		`<Default Extension="xml" ContentType="application/xml"/>`+
		`<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`+
		ctOverrides.String()+`</Types>`)
	_ = add("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
	_ = add("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>`+wbSheets.String()+`</sheets>`+defNamesXML+`</workbook>`)
	_ = add("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+wbRels.String()+`</Relationships>`)

	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// ==================== SECONDARY EXPORTERS (CSV/TSV/HTML/MD/RTF/TXT) ====================

func buildDelimitedBytes(sheets []OfficeSheet, delim rune) []byte {
	var buf bytes.Buffer
	if delim == ',' {
		buf.Write([]byte{0xEF, 0xBB, 0xBF}) // UTF-8 BOM for clean Excel RU open
	}
	w := csv.NewWriter(&buf)
	w.Comma = delim
	if len(sheets) > 0 {
		sh := sheets[0]
		maxR, maxC := 0, 0
		for ref := range sh.Cells {
			c, r := parseCellCoord(strings.ToUpper(ref))
			if r > maxR {
				maxR = r
			}
			if c+1 > maxC {
				maxC = c + 1
			}
		}
		for r := 1; r <= maxR; r++ {
			row := make([]string, maxC)
			for c := 0; c < maxC; c++ {
				row[c] = sh.Cells[fmt.Sprintf("%s%d", colIndexToLetters(c), r)]
			}
			_ = w.Write(row)
		}
	}
	w.Flush()
	return buf.Bytes()
}

func buildStandaloneHTML(req OfficeExportRequest) []byte {
	title := html.EscapeString(nonEmpty(req.Title, "Luma Office Document"))
	var body strings.Builder
	switch req.Kind {
	case "slides":
		body.WriteString(`<style>body{margin:0;background:#09090b;color:#f8fafc;font-family:system-ui,sans-serif;padding:24px;display:flex;flex-direction:column;gap:24px;align-items:center}.slide{position:relative;width:960px;height:540px;border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.6)}</style>`)
		for _, sl := range req.Slides {
			body.WriteString(fmt.Sprintf(`<section class="slide" style="background:%s">`, html.EscapeString(nonEmpty(sl.Background, "#0f172a"))))
			for _, el := range sl.Elements {
				if el.Type == "image" && el.ImageSrc != "" {
					body.WriteString(fmt.Sprintf(`<img src="%s" style="position:absolute;left:%.2f%%;top:%.2f%%;width:%.2f%%;height:%.2f%%;object-fit:contain"/>`, el.ImageSrc, el.X, el.Y, el.W, el.H))
				} else {
					body.WriteString(fmt.Sprintf(`<div style="position:absolute;left:%.2f%%;top:%.2f%%;width:%.2f%%;height:%.2f%%;color:%s;font-size:%dpx;font-weight:%s;text-align:%s;white-space:pre-wrap">%s</div>`,
						el.X, el.Y, el.W, el.H, nonEmpty(el.Color, "#fff"), maxInt(el.FontSize, 18), boolStr(el.Bold, "700", "400"), nonEmpty(el.Align, "left"), html.EscapeString(el.Text)))
				}
			}
			body.WriteString(`</section>`)
		}
	case "sheets":
		body.WriteString(`<style>body{font-family:system-ui,sans-serif;padding:24px;background:#fff;color:#0f172a}table{border-collapse:collapse;width:100%;margin-bottom:24px}td,th{border:1px solid #cbd5e1;padding:6px 10px;font-size:13px}</style>`)
		for _, sh := range req.Sheets {
			body.WriteString("<h2>" + html.EscapeString(sh.Name) + "</h2><table>")
			maxR, maxC := 1, 1
			for ref := range sh.Cells {
				c, r := parseCellCoord(strings.ToUpper(ref))
				if r > maxR {
					maxR = r
				}
				if c+1 > maxC {
					maxC = c + 1
				}
			}
			for r := 1; r <= maxR; r++ {
				body.WriteString("<tr>")
				for c := 0; c < maxC; c++ {
					body.WriteString("<td>" + html.EscapeString(sh.Cells[fmt.Sprintf("%s%d", colIndexToLetters(c), r)]) + "</td>")
				}
				body.WriteString("</tr>")
			}
			body.WriteString("</table>")
		}
	default:
		body.WriteString(`<style>body{max-width:820px;margin:40px auto;padding:0 24px;font-family:system-ui,sans-serif;line-height:1.6;color:#0f172a}</style>`)
		body.WriteString(req.DocHTML)
	}
	return []byte("<!doctype html><html lang=\"ru\"><head><meta charset=\"utf-8\"><title>" + title + "</title></head><body>" + body.String() + "</body></html>")
}

func buildMarkdownBytes(req OfficeExportRequest) []byte {
	var out strings.Builder
	switch req.Kind {
	case "slides":
		for i, sl := range req.Slides {
			out.WriteString(fmt.Sprintf("## Слайд %d: %s\n\n", i+1, sl.Title))
			for _, el := range sl.Elements {
				if el.Text != "" {
					out.WriteString(el.Text + "\n\n")
				}
			}
			out.WriteString("---\n\n")
		}
	case "sheets":
		for _, sh := range req.Sheets {
			out.WriteString("### " + sh.Name + "\n\n")
			out.WriteString(string(buildDelimitedBytes([]OfficeSheet{sh}, ',')) + "\n")
		}
	default:
		s := req.DocHTML
		s = regexp.MustCompile(`(?is)<h1[^>]*>(.*?)</h1>`).ReplaceAllString(s, "# $1\n\n")
		s = regexp.MustCompile(`(?is)<h2[^>]*>(.*?)</h2>`).ReplaceAllString(s, "## $1\n\n")
		s = regexp.MustCompile(`(?is)<h3[^>]*>(.*?)</h3>`).ReplaceAllString(s, "### $1\n\n")
		s = regexp.MustCompile(`(?is)<(strong|b)[^>]*>(.*?)</(?:strong|b)>`).ReplaceAllString(s, "**$2**")
		s = regexp.MustCompile(`(?is)<(em|i)[^>]*>(.*?)</(?:em|i)>`).ReplaceAllString(s, "*$2*")
		s = regexp.MustCompile(`(?is)<li[^>]*>(.*?)</li>`).ReplaceAllString(s, "- $1\n")
		s = regexp.MustCompile(`(?is)</(p|div)>`).ReplaceAllString(s, "\n\n")
		s = html.UnescapeString(htmlTagStripRe.ReplaceAllString(s, ""))
		out.WriteString(strings.TrimSpace(s))
	}
	return []byte(out.String())
}

func buildRTFBytes(title, docHTML, docText string) []byte {
	plain := strings.TrimSpace(docText)
	if plain == "" {
		plain = html.UnescapeString(htmlTagStripRe.ReplaceAllString(strings.ReplaceAll(docHTML, "</p>", "\n"), ""))
	}
	var out strings.Builder
	out.WriteString(`{\rtf1\ansi\deff0{\fonttbl{\f0 Segoe UI;}}\fs24 `)
	for _, r := range plain {
		switch {
		case r == '\\' || r == '{' || r == '}':
			out.WriteString(`\` + string(r))
		case r == '\n':
			out.WriteString(`\par `)
		case r > 127:
			out.WriteString(fmt.Sprintf(`\u%d?`, r))
		default:
			out.WriteRune(r)
		}
	}
	out.WriteString("}")
	return []byte(out.String())
}

func buildPlainTextBytes(req OfficeExportRequest) []byte {
	if req.Kind == "slides" {
		return buildMarkdownBytes(req)
	}
	if req.Kind == "sheets" {
		return buildDelimitedBytes(req.Sheets, '\t')
	}
	if strings.TrimSpace(req.DocText) != "" {
		return []byte(req.DocText)
	}
	return []byte(strings.TrimSpace(html.UnescapeString(htmlTagStripRe.ReplaceAllString(strings.ReplaceAll(req.DocHTML, "</p>", "\n"), ""))))
}

// ==================== HELPERS ====================

func xmlEsc(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func colIndexToLetters(idx int) string {
	res := ""
	n := idx
	for {
		res = string(rune('A'+(n%26))) + res
		n = n/26 - 1
		if n < 0 {
			break
		}
	}
	return res
}

func parseCellCoord(ref string) (int, int) {
	col := 0
	row := 0
	i := 0
	for i < len(ref) && ref[i] >= 'A' && ref[i] <= 'Z' {
		col = col*26 + int(ref[i]-'A') + 1
		i++
	}
	if i < len(ref) {
		row, _ = strconv.Atoi(ref[i:])
	}
	return col - 1, row
}

func clampPct(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return float64(int(v*10)) / 10.0
}

func clampRange(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func maxFloat(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func nonEmpty(a, fallback string) string {
	if strings.TrimSpace(a) != "" {
		return a
	}
	return fallback
}

func boolStr(b bool, t, f string) string {
	if b {
		return t
	}
	return f
}

func cleanHex6(s string) string {
	c := strings.TrimPrefix(strings.TrimSpace(s), "#")
	if len(c) == 6 {
		for _, ch := range c {
			if !((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
				return ""
			}
		}
		return strings.ToUpper(c)
	}
	return ""
}

func isLightHex(s string) bool {
	h := cleanHex6(s)
	if h == "" {
		return false
	}
	r, _ := strconv.ParseInt(h[0:2], 16, 64)
	g, _ := strconv.ParseInt(h[2:4], 16, 64)
	b, _ := strconv.ParseInt(h[4:6], 16, 64)
	return (r*299+g*587+b*114)/1000 > 155
}

func truncateUTF8(s string, maxRunes int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= maxRunes {
		return string(r)
	}
	return string(r[:maxRunes]) + "…"
}

func plainTextToHTML(txt string) string {
	var out strings.Builder
	for _, ln := range strings.Split(strings.ReplaceAll(txt, "\r\n", "\n"), "\n") {
		if strings.TrimSpace(ln) == "" {
			out.WriteString("<p><br/></p>")
		} else {
			out.WriteString("<p>" + html.EscapeString(ln) + "</p>")
		}
	}
	return out.String()
}

func markdownToSimpleHTML(md string) string {
	var out strings.Builder
	for _, raw := range strings.Split(strings.ReplaceAll(md, "\r\n", "\n"), "\n") {
		ln := strings.TrimSpace(raw)
		switch {
		case strings.HasPrefix(ln, "### "):
			out.WriteString("<h3>" + html.EscapeString(ln[4:]) + "</h3>")
		case strings.HasPrefix(ln, "## "):
			out.WriteString("<h2>" + html.EscapeString(ln[3:]) + "</h2>")
		case strings.HasPrefix(ln, "# "):
			out.WriteString("<h1>" + html.EscapeString(ln[2:]) + "</h1>")
		case strings.HasPrefix(ln, "- ") || strings.HasPrefix(ln, "* "):
			out.WriteString("<p>• " + html.EscapeString(ln[2:]) + "</p>")
		case ln == "":
			out.WriteString("<p><br/></p>")
		default:
			out.WriteString("<p>" + html.EscapeString(ln) + "</p>")
		}
	}
	return out.String()
}

func extractHTMLBody(src string) string {
	re := regexp.MustCompile(`(?is)<body[^>]*>(.*?)</body>`)
	if m := re.FindStringSubmatch(src); len(m) == 2 {
		return strings.TrimSpace(m[1])
	}
	return src
}

func stripRTFToText(src string) string {
	reGrp := regexp.MustCompile(`\{\\\*[^}]*\}`)
	s := reGrp.ReplaceAllString(src, "")
	s = strings.ReplaceAll(s, `\par`, "\n")
	reCtrl := regexp.MustCompile(`\\[a-zA-Z]+-?\d*\s?`)
	s = reCtrl.ReplaceAllString(s, "")
	s = strings.ReplaceAll(s, "{", "")
	s = strings.ReplaceAll(s, "}", "")
	return strings.TrimSpace(s)
}

func extractReadableStrings(raw []byte) string {
	var out []string
	var cur strings.Builder
	for _, b := range raw {
		if b >= 32 && b < 127 {
			cur.WriteByte(b)
		} else {
			if cur.Len() >= 6 {
				out = append(out, cur.String())
			}
			cur.Reset()
		}
	}
	if len(out) > 120 {
		out = out[:120]
	}
	return strings.Join(out, "\n")
}

func textToFallbackSlides(title, txt string) []OfficeSlide {
	lines := strings.Split(txt, "\n")
	var slides []OfficeSlide
	for i := 0; i < len(lines) && len(slides) < 20; i += 8 {
		end := minInt(i+8, len(lines))
		chunk := strings.Join(lines[i:end], "\n")
		slides = append(slides, OfficeSlide{
			ID: fmt.Sprintf("ppt_%d", len(slides)+1), Title: fmt.Sprintf("%s · Слайд %d", title, len(slides)+1),
			Background: "#0f172a", Transition: "fade",
			Elements: []OfficeSlideElement{{
				ID: fmt.Sprintf("ppt_el_%d", len(slides)+1), Type: "text", X: 8, Y: 14, W: 84, H: 74,
				Text: chunk, FontSize: 18, Color: "#f8fafc",
			}},
		})
	}
	if len(slides) == 0 {
		slides = append(slides, OfficeSlide{ID: "ppt_1", Title: title, Background: "#0f172a", Transition: "fade"})
	}
	return slides
}

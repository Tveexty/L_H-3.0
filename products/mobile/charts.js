const base = "http://schemas.openxmlformats.org/",
  rel = base + "officeDocument/2006/relationships",
  ns = base + "drawingml/2006/",
  mime = "application/vnd.openxmlformats-officedocument.";
const xml = (t) =>
  String(t)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const relations = (type, name) =>
  '<Relationships xmlns="' +
  base +
  'package/2006/relationships"><Relationship Id="rId1" Type="' +
  rel +
  "/" +
  type +
  '" Target="' +
  name +
  '"/></Relationships>';
export function writeChart(files, id, chart, sheet, calc) {
  if (!chart) return "";
  const { col, start, end } = chart;
  if (
    !/^[A-Z]{1,3}$/.test(col) ||
    ![start, end].every(Number.isInteger) ||
    start < 1 ||
    end < start ||
    end > 1048576 ||
    end - start >= 1000
  )
    throw Error("Проверьте данные диаграммы");
  const formula =
    "'" +
    xml(sheet.name.replaceAll("'", "''")) +
    "'!$" +
    col +
    "$" +
    start +
    ":$" +
    col +
    "$" +
    end;
  let pts = "";
  for (let r = start; r <= end; r++) {
    const n = calc(col + r);
    if (n !== "" && Number.isFinite(+n))
      pts +=
        '<c:pt idx="' + (r - start) + '"><c:v>' + Number(n) + "</c:v></c:pt>";
  }
  files["xl/worksheets/_rels/sheet" + id + ".xml.rels"] = relations(
    "drawing",
    "../drawings/drawing" + id + ".xml",
  );
  files["xl/drawings/_rels/drawing" + id + ".xml.rels"] = relations(
    "chart",
    "../charts/chart" + id + ".xml",
  );
  files["xl/drawings/drawing" + id + ".xml"] =
    '<xdr:wsDr xmlns:xdr="' +
    ns +
    'spreadsheetDrawing" xmlns:a="' +
    ns +
    'main" xmlns:c="' +
    ns +
    'chart" xmlns:r="' +
    rel +
    '"><xdr:oneCellAnchor><xdr:from><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="4600000" cy="2900000"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Luma Chart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' +
    ns +
    'chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>';
  files["xl/charts/chart" + id + ".xml"] =
    '<c:chartSpace xmlns:c="' +
    ns +
    'chart"><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:idx val="0"/><c:order val="0"/><c:val><c:numRef><c:f>' +
    formula +
    '</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' +
    (end - start + 1) +
    '"/>' +
    pts +
    '</c:numCache></c:numRef></c:val></c:ser><c:axId val="1"/><c:axId val="2"/></c:barChart><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx></c:plotArea><c:plotVisOnly val="1"/></c:chart></c:chartSpace>';
  return '<drawing xmlns:r="' + rel + '" r:id="rId1"/>';
}
export function chartTypes(files) {
  return Object.keys(files)
    .filter((k) => /^xl\/(?:drawings\/drawing|charts\/chart)\d+\.xml$/.test(k))
    .map(
      (k) =>
        '<Override PartName="/' +
        k +
        '" ContentType="' +
        mime +
        "drawing" +
        (k.startsWith("xl/charts/") ? "ml.chart" : "") +
        '+xml"/>',
    )
    .join("");
}
export function readChart(path, files, read, all, relations) {
  for (const drawing of relations(path).values()) {
    if (!/^xl\/drawings\/drawing\d+\.xml$/.test(drawing) || !files[drawing])
      continue;
    for (const chart of relations(drawing).values()) {
      if (!/^xl\/charts\/chart\d+\.xml$/.test(chart) || !files[chart]) continue;
      const val = all(read(chart), "val")[0];
      if (!val) continue;
      const m = all(val, "f")[0]?.textContent?.match(
        /!\$?([A-Z]{1,3})\$?(\d+):\$?\1\$?(\d+)$/,
      );
      if (
        m &&
        +m[2] > 0 &&
        +m[3] >= +m[2] &&
        +m[3] <= 1048576 &&
        +m[3] - m[2] < 1000
      )
        return { col: m[1], start: +m[2], end: +m[3] };
    }
  }
}

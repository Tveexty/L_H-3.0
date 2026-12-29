const base = "http://schemas.openxmlformats.org/",
  rel = base + "officeDocument/2006/relationships",
  ns = base + "drawingml/2006/",
  mime = "application/vnd.openxmlformats-officedocument.";
const xml = (t) =>
  String(t ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const DEFAULT_COLORS = [
  "217346",
  "2B579A",
  "D97706",
  "DC2626",
  "7C3AED",
  "0891B2",
  "DB2777",
];
export const chartTypeLabels = [
  ["column", "Столбчатая"],
  ["bar", "Линейчатая"],
  ["line", "Линейная"],
  ["area", "Областная"],
  ["pie", "Круговая"],
  ["doughnut", "Кольцевая"],
  ["scatter", "Точечная"],
  ["combo", "Комбинированная"],
  ["histogram", "Гистограмма"],
  ["radar", "Лепестковая"],
];
function relationsList(items) {
  return (
    '<Relationships xmlns="' +
    base +
    'package/2006/relationships">' +
    items
      .map(
        ([id, type, target]) =>
          '<Relationship Id="' +
          id +
          '" Type="' +
          rel +
          "/" +
          type +
          '" Target="' +
          target +
          '"/>',
      )
      .join("") +
    "</Relationships>"
  );
}
export function normalizeChart(ch, idx = 0) {
  if (!ch) return null;
  if (Array.isArray(ch.series) && ch.series.length) return ch;
  return {
    id: ch.id || "ch" + (idx + 1),
    type: ch.type || "column",
    title: ch.title || "Диаграмма " + (idx + 1),
    catCol: ch.catCol || "",
    series: [
      {
        col: ch.col || "A",
        name: ch.name || ch.col || "Ряд 1",
        color: ch.color || "#" + DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
      },
    ],
    start: ch.start,
    end: ch.end,
    legend: ch.legend ?? true,
    dataLabels: !!ch.dataLabels,
    x: ch.x ?? 420 + (idx % 2) * 30,
    y: ch.y ?? 60 + idx * 24,
    w: ch.w ?? 380,
    h: ch.h ?? 250,
  };
}
function rangeFormula(sheetName, col, start, end) {
  return (
    "'" +
    xml(sheetName.replaceAll("'", "''")) +
    "'!$" +
    col +
    "$" +
    start +
    ":$" +
    col +
    "$" +
    end
  );
}
function numCacheXML(col, start, end, calc) {
  let pts = "";
  for (let r = start; r <= end; r++) {
    const n = calc(col + r);
    if (n !== "" && Number.isFinite(+n))
      pts +=
        '<c:pt idx="' + (r - start) + '"><c:v>' + Number(n) + "</c:v></c:pt>";
  }
  return (
    '<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' +
    (end - start + 1) +
    '"/>' +
    pts +
    "</c:numCache>"
  );
}
function strCacheXML(col, start, end, calc) {
  let pts = "";
  for (let r = start; r <= end; r++) {
    const v = calc(col + r);
    if (v !== "")
      pts += '<c:pt idx="' + (r - start) + '"><c:v>' + xml(v) + "</c:v></c:pt>";
  }
  return (
    '<c:strCache><c:ptCount val="' +
    (end - start + 1) +
    '"/>' +
    pts +
    "</c:strCache>"
  );
}
function buildSeriesXML(s, si, chart, sheet, calc) {
  const { start, end, catCol } = chart;
  const clr = /^[#]?([0-9a-f]{6})$/i.exec(s.color || "")?.[1] ||
    DEFAULT_COLORS[si % DEFAULT_COLORS.length];
  const valF = rangeFormula(sheet.name, s.col, start, end);
  const catXML = catCol
    ? "<c:cat><c:strRef><c:f>" +
      rangeFormula(sheet.name, catCol, start, end) +
      "</c:f>" +
      strCacheXML(catCol, start, end, calc) +
      "</c:strRef></c:cat>"
    : "";
  const txXML = s.name
    ? "<c:tx><c:v>" + xml(s.name) + "</c:v></c:tx>"
    : "";
  const spPr =
    "<c:spPr><a:solidFill><a:srgbClr val=\"" +
    clr.toUpperCase() +
    '"/></a:solidFill></c:spPr>';
  if (chart.type === "scatter") {
    const xCol = catCol || s.col;
    return (
      '<c:ser><c:idx val="' +
      si +
      '"/><c:order val="' +
      si +
      '"/>' +
      txXML +
      spPr +
      "<c:xVal><c:numRef><c:f>" +
      rangeFormula(sheet.name, xCol, start, end) +
      "</c:f>" +
      numCacheXML(xCol, start, end, calc) +
      "</c:numRef></c:xVal><c:yVal><c:numRef><c:f>" +
      valF +
      "</c:f>" +
      numCacheXML(s.col, start, end, calc) +
      "</c:numRef></c:yVal></c:ser>"
    );
  }
  return (
    '<c:ser><c:idx val="' +
    si +
    '"/><c:order val="' +
    si +
    '"/>' +
    txXML +
    spPr +
    catXML +
    "<c:val><c:numRef><c:f>" +
    valF +
    "</c:f>" +
    numCacheXML(s.col, start, end, calc) +
    "</c:numRef></c:val></c:ser>"
  );
}
function buildChartXML(chart, sheet, calc) {
  const { start, end, series } = chart;
  for (const s of series) {
    if (
      !/^[A-Z]{1,3}$/.test(s.col) ||
      ![start, end].every(Number.isInteger) ||
      start < 1 ||
      end < start ||
      end > 1048576 ||
      end - start >= 1000
    )
      throw Error("Проверьте данные диаграммы");
  }
  const titleXML = chart.title
    ? '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ru-RU" sz="1200" b="1"/><a:t>' +
      xml(chart.title) +
      "</a:t></a:r></a:p></c:rich></c:tx><c:overlay val=\"0\"/></c:title>"
    : '<c:autoTitleDeleted val="1"/>';
  const legendXML = chart.legend
    ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>'
    : "";
  const dLbls = chart.dataLabels
    ? '<c:dLbls><c:showVal val="1"/></c:dLbls>'
    : "";
  const axesXY =
    '<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx>' +
    '<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>';
  const allSer = series.map((s, si) => buildSeriesXML(s, si, chart, sheet, calc)).join("");
  let plot = "";
  switch (chart.type) {
    case "bar":
      plot =
        '<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/>' +
        allSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:barChart>' +
        axesXY;
      break;
    case "line":
      plot =
        '<c:lineChart><c:grouping val="standard"/>' +
        allSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:lineChart>' +
        axesXY;
      break;
    case "area":
      plot =
        '<c:areaChart><c:grouping val="standard"/>' +
        allSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:areaChart>' +
        axesXY;
      break;
    case "pie":
      plot =
        "<c:pieChart><c:varyColors val=\"1\"/>" +
        buildSeriesXML(series[0], 0, chart, sheet, calc) +
        dLbls +
        "</c:pieChart>";
      break;
    case "doughnut":
      plot =
        '<c:doughnutChart><c:varyColors val="1"/>' +
        buildSeriesXML(series[0], 0, chart, sheet, calc) +
        dLbls +
        '<c:holeSize val="50"/></c:doughnutChart>';
      break;
    case "scatter":
      plot =
        '<c:scatterChart><c:scatterStyle val="lineMarker"/>' +
        allSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:scatterChart>' +
        '<c:valAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:valAx>' +
        '<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>';
      break;
    case "radar":
      plot =
        '<c:radarChart><c:radarStyle val="marker"/>' +
        allSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:radarChart>' +
        axesXY;
      break;
    case "combo": {
      const barSer = buildSeriesXML(series[0], 0, chart, sheet, calc);
      const lineSer = series
        .slice(1)
        .map((s, si) => buildSeriesXML(s, si + 1, { ...chart, type: "line" }, sheet, calc))
        .join("");
      plot =
        '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>' +
        barSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:barChart>' +
        (lineSer
          ? '<c:lineChart><c:grouping val="standard"/>' +
            lineSer +
            '<c:axId val="1"/><c:axId val="2"/></c:lineChart>'
          : "") +
        axesXY;
      break;
    }
    default:
      plot =
        '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>' +
        allSer +
        dLbls +
        '<c:axId val="1"/><c:axId val="2"/></c:barChart>' +
        axesXY;
  }
  const extTypeXML =
    chart.type === "histogram" ||
    chart.type === "waterfall" ||
    chart.type === "combo"
      ? '<c:extLst><c:ext uri="{LUMA-CHART-TYPE}"><c:lumaType val="' +
        xml(chart.type) +
        '"/></c:ext></c:extLst>'
      : "";
  return (
    '<c:chartSpace xmlns:c="' +
    ns +
    'chart" xmlns:a="' +
    ns +
    'main"><c:chart>' +
    titleXML +
    "<c:plotArea><c:layout/>" +
    plot +
    "</c:plotArea>" +
    legendXML +
    '<c:plotVisOnly val="1"/></c:chart>' +
    extTypeXML +
    "</c:chartSpace>"
  );
}
export function writeCharts(files, sheetId, charts, sheet, calc, counter = { n: 0 }) {
  const list = (charts || []).map((c, i) => normalizeChart(c, i)).filter(Boolean);
  if (!list.length) return "";
  const drawingRels = [];
  let anchors = "";
  list.forEach((chart, idx) => {
    const cid = ++counter.n;
    files["xl/charts/chart" + cid + ".xml"] = buildChartXML(chart, sheet, calc);
    drawingRels.push(["rId" + (idx + 1), "chart", "../charts/chart" + cid + ".xml"]);
    const colIdx = Math.max(0, Math.round((chart.x || 420) / 108));
    const rowIdx = Math.max(0, Math.round((chart.y || 60) / 42));
    const cx = Math.round(Math.max(240, chart.w || 380) * 12000);
    const cy = Math.round(Math.max(160, chart.h || 250) * 11600);
    anchors +=
      '<xdr:oneCellAnchor><xdr:from><xdr:col>' +
      colIdx +
      "</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>" +
      rowIdx +
      '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="' +
      cx +
      '" cy="' +
      cy +
      '"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' +
      (idx + 2) +
      '" name="' +
      xml(chart.title || "Luma Chart") +
      '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' +
      ns +
      'chart"><c:chart r:id="rId' +
      (idx + 1) +
      '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>';
  });
  files["xl/worksheets/_rels/sheet" + sheetId + ".xml.rels"] = relationsList([
    ["rId1", "drawing", "../drawings/drawing" + sheetId + ".xml"],
  ]);
  files["xl/drawings/_rels/drawing" + sheetId + ".xml.rels"] = relationsList(drawingRels);
  files["xl/drawings/drawing" + sheetId + ".xml"] =
    '<xdr:wsDr xmlns:xdr="' +
    ns +
    'spreadsheetDrawing" xmlns:a="' +
    ns +
    'main" xmlns:c="' +
    ns +
    'chart" xmlns:r="' +
    rel +
    '">' +
    anchors +
    "</xdr:wsDr>";
  return '<drawing xmlns:r="' + rel + '" r:id="rId1"/>';
}
export function writeChart(files, id, chart, sheet, calc) {
  if (!chart) return "";
  return writeCharts(files, id, [chart], sheet, calc, { n: id - 1 });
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
function parseChartType(doc, all) {
  const extType = all(doc, "lumaType")[0]?.getAttribute("val");
  if (
    extType &&
    ["histogram", "waterfall", "combo"].includes(extType)
  )
    return extType;
  if (all(doc, "barChart").length && all(doc, "lineChart").length) return "combo";
  if (all(doc, "lineChart").length) return "line";
  if (all(doc, "areaChart").length) return "area";
  if (all(doc, "pieChart").length) return "pie";
  if (all(doc, "doughnutChart").length) return "doughnut";
  if (all(doc, "scatterChart").length) return "scatter";
  if (all(doc, "radarChart").length) return "radar";
  const barDir = all(doc, "barDir")[0]?.getAttribute("val");
  return barDir === "bar" ? "bar" : "column";
}
export function readCharts(path, files, read, all, relations) {
  const out = [];
  for (const drawing of relations(path).values()) {
    if (!/^xl\/drawings\/drawing\d+\.xml$/.test(drawing) || !files[drawing])
      continue;
    let idx = 0;
    for (const chart of relations(drawing).values()) {
      if (!/^xl\/charts\/chart\d+\.xml$/.test(chart) || !files[chart]) continue;
      const doc = read(chart);
      const type = parseChartType(doc, all);
      const sers = all(doc, "ser");
      const series = [];
      let start = 0,
        end = 0,
        catCol = "";
      for (const ser of sers) {
        const valNode = all(ser, "val")[0] || all(ser, "yVal")[0];
        const fText = all(valNode || ser, "f")[0]?.textContent || "";
        const m = fText.match(/!\$?([A-Z]{1,3})\$?(\d+):\$?\1\$?(\d+)$/);
        if (!m) continue;
        const s0 = +m[2],
          e0 = +m[3];
        if (s0 > 0 && e0 >= s0 && e0 <= 1048576 && e0 - s0 < 1000) {
          if (!start) {
            start = s0;
            end = e0;
          }
          const clr = all(ser, "srgbClr")[0]?.getAttribute("val");
          const tx = all(all(ser, "tx")[0] || doc, "v")[0]?.textContent || "";
          series.push({
            col: m[1],
            name: tx || m[1],
            color:
              clr && /^[0-9a-f]{6}$/i.test(clr)
                ? "#" + clr
                : "#" + DEFAULT_COLORS[series.length % DEFAULT_COLORS.length],
          });
        }
        if (!catCol) {
          const catNode = all(ser, "cat")[0] || all(ser, "xVal")[0];
          const cf = catNode && all(catNode, "f")[0]?.textContent;
          const cm = cf?.match(/!\$?([A-Z]{1,3})\$?\d+:\$?\1\$?\d+$/);
          if (cm) catCol = cm[1];
        }
      }
      if (!series.length) continue;
      const title =
        all(doc, "title").length
          ? all(all(doc, "title")[0], "t")
              .map((t) => t.textContent)
              .join("")
          : "";
      out.push({
        id: "ch_imp_" + ++idx,
        type,
        title: title || "Диаграмма " + idx,
        catCol,
        series,
        start,
        end,
        legend: !!all(doc, "legend").length,
        dataLabels: !!all(doc, "dLbls").length,
        col: series[0].col,
        x: 420 + ((idx - 1) % 2) * 30,
        y: 60 + (idx - 1) * 24,
        w: 380,
        h: 250,
      });
    }
  }
  return out;
}
export function readChart(path, files, read, all, relations) {
  const first = readCharts(path, files, read, all, relations)[0];
  return first ? { col: first.series[0].col, start: first.start, end: first.end } : undefined;
}


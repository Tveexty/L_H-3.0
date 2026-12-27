import ts from "typescript";
import lib from "typescript/lib/lib.es5.d.ts" with { type: "text" };
import dom from "typescript/lib/lib.dom.d.ts" with { type: "text" };
import promise from "typescript/lib/lib.es2015.promise.d.ts" with { type: "text" };
const sources = new Map();
let rev = 0;
const config = {
  allowJs: true,
  checkJs: true,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Node10,
};
const service = ts.createLanguageService({
  getCompilationSettings: () => config,
  getCurrentDirectory: () => "/",
  getDefaultLibFileName: () => "/lib.d.ts",
  getScriptFileNames: () => [...sources.keys(), "/lib.d.ts"],
  getScriptVersion: (f) => (f === "/lib.d.ts" ? "1" : String(rev)),
  getScriptSnapshot: (f) => {
    const src =
      f === "/lib.d.ts" ? lib + "\n" + promise + "\n" + dom : sources.get(f);
    return src == null ? undefined : ts.ScriptSnapshot.fromString(src);
  },
  readFile: (f) => sources.get(f),
  fileExists: (f) => sources.has(f),
  readDirectory: () => [],
});
self.onmessage = ({ data: { id, files, file, pos, op } }) => {
  try {
    if (files) {
      sources.clear();
      for (const f of files) sources.set("/" + f.name, f.text);
      rev++;
    }
    const name = "/" + file,
      location = (item) => ({
        file: item.fileName.slice(1),
        start: item.textSpan.start,
        length: item.textSpan.length,
      });
    const text = ts.displayPartsToString;
    let result;
    switch (op) {
      case "complete":
        result = (
          service.getCompletionsAtPosition(name, pos, {})?.entries || []
        ).map((e) => ({ label: e.name, detail: e.kind }));
        break;
      case "definition":
        result = (service.getDefinitionAtPosition(name, pos) || []).map(
          location,
        );
        break;
      case "references":
        result = (service.getReferencesAtPosition(name, pos) || []).map(
          location,
        );
        break;
      case "rename":
        result = (
          service.findRenameLocations(name, pos, false, false) || []
        ).map(location);
        break;
      case "info": {
        const q = service.getQuickInfoAtPosition(name, pos),
          sig = service.getSignatureHelpItems(name, pos, {}),
          s = sig?.items[sig.selectedItemIndex];
        result = [
          q ? text(q.displayParts) : "",
          q ? text(q.documentation) : "",
          s
            ? text(s.prefixDisplayParts) +
              s.parameters.map((p) => text(p.displayParts)).join(", ") +
              text(s.suffixDisplayParts)
            : "",
        ]
          .filter(Boolean)
          .join("\n");
        break;
      }
      case "diagnostics":
        result = [
          ...service.getSyntacticDiagnostics(name),
          ...service.getSemanticDiagnostics(name),
        ].map((d) => ({
          file,
          start: d.start || 0,
          length: d.length || 0,
          message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
        }));
        break;
      case "format":
        result = service.getFormattingEditsForDocument(name, {
          indentSize: 2,
          tabSize: 2,
          convertTabsToSpaces: true,
          newLineCharacter: "\n",
          insertSpaceAfterCommaDelimiter: true,
          insertSpaceBeforeAndAfterBinaryOperators: true,
        });
        break;
      case "bundle":
        result = files
          .filter((f) => !f.name.endsWith(".d.ts"))
          .map((f) => [
            f.name,
            ts.transpileModule(f.text, {
              fileName: f.name,
              compilerOptions: {
                target: ts.ScriptTarget.ES2020,
                module: ts.ModuleKind.CommonJS,
              },
            }).outputText,
          ]);
        break;
      case "compile":
        result = ts.transpileModule(sources.get(name), {
          compilerOptions: {
            target: ts.ScriptTarget.ES2020,
            module: ts.ModuleKind.ESNext,
          },
        }).outputText;
        break;
    }
    postMessage({ id, result });
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
};

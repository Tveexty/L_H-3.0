import mono from "./fonts/LiberationMono-Regular.ttf";
import serif from "./fonts/LiberationSerif-Regular.ttf";
import sans from "./fonts/LiberationSans-Regular.ttf";
import open from "./fonts/OpenSans-Regular.ttf";
import condensed from "./fonts/OpenSans-CondLight.ttf";
import heavy from "./fonts/OpenSans-ExtraBold.ttf";

// WebView does not normally include the desktop Office fonts.
const families = {
  "Liberation Sans": sans,
  "Liberation Mono": mono,
  "Liberation Serif": serif,
  "Open Sans": open,
  "Open Sans Condensed Light": condensed,
  "Open Sans ExtraBold": heavy,
};
for (const [name, src] of Object.entries({
  ...families,
  "Times New Roman": serif,
  "Courier New": mono,
  Arial: sans,
  Calibri: sans,
  Georgia: serif,
  Verdana: open,
})) {
  document.fonts.add(
    new FontFace(
      name,
      'local("' +
        name +
        '"),url("data:font/ttf;base64,' +
        src +
        '") format("truetype")',
    ),
  );
}
export const extraFonts = Object.keys(families);

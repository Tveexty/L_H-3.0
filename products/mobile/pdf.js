// Load PDF.js only when the user chooses a PDF. All runtime assets are packaged.
export async function showPDF(blob, container) {
  const base = location.origin;
  const { getDocument, GlobalWorkerOptions } = await import(
    base + "/pdf-runtime.js"
  );
  GlobalWorkerOptions.workerSrc = base + "/pdf-worker.js";
  const pdf = await getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
  container.innerHTML =
    '<div class="row"><button id="priorPage">←</button><span></span><button id="nextPage">→</button></div><canvas></canvas>';
  let n = 1;
  const canvas = container.querySelector("canvas");
  async function render() {
    const buttons = container.querySelectorAll("button");
    for (const b of buttons) b.disabled = true;
    const page = await pdf.getPage(n);
    const unit = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(2.2, 3000 / Math.max(unit.width, unit.height)),
    });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport })
      .promise;
    container.querySelector("span").textContent = n + " / " + pdf.numPages;
    buttons[0].disabled = n <= 1;
    buttons[1].disabled = n >= pdf.numPages;
    page.cleanup();
  }
  container.querySelector("#priorPage").onclick = () => {
    n--;
    render();
  };
  container.querySelector("#nextPage").onclick = () => {
    n++;
    render();
  };
  await render();
  return () => pdf.destroy();
}

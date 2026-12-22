// Ollama frames may span multiple network reads (including within a UTF-8 character).
export async function readNeuralStream(response: Response, render: (s: string) => void) {
  if (!response.ok || !response.body) throw new Error('Ошибка AI · HTTP ' + response.status);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '',
    answer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error('Ответ модели прерван');
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const frame = JSON.parse(line);
        if (frame.error) throw new Error(frame.error);
        if (frame.done) return answer;
        answer += frame.delta || '';
      }
      render(answer);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

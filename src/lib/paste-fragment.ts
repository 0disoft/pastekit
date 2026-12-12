export const maxRoundtripHtmlChars = 1_500_000;
export function parsePaste(html: string) {
  if (!html.trim()) throw new Error("붙여넣은 내용이 없습니다.");
  if (html.length > maxRoundtripHtmlChars)
    throw new Error("비교할 내용이 너무 큽니다. 150만 자 이하로 가져와 주세요.");
  const template = document.createElement("template");
  // Template contents remain inert: pasted resources and event handlers never mount.
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, 0xffffffff);
  let count = 0;
  while (walker.nextNode())
    if (++count > 20_000)
      throw new Error("비교할 글의 구조가 너무 복잡합니다. 더 작은 구간으로 가져와 주세요.");
  return template.content;
}

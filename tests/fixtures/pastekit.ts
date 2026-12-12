import { convert, availableOutput } from "../../src/lib/convert";
export async function convertedOutput(...args: Parameters<typeof convert>) {
  const result = availableOutput(await convert(...args));
  if (!result) throw new Error("Expected an available output");
  return result;
}

// Each row pairs the same source with both clipboard representations.
export const markdownCases: [string, string, string, string][] = [
  ["heading", "# 제목", "제목", "<h1>제목</h1>"],
  ["alternate heading", "Title\n===", "Title", "<h1>Title</h1>"],
  ["paragraph separation", "one\n\ntwo", "one\n\ntwo", "<p>two</p>"],
  ["soft break", "one\ntwo", "one\ntwo", "<br>"],
  ["hard break", "one  \ntwo", "one\ntwo", "<br>"],
  ["bold", "**한글**", "한글", "<strong>한글</strong>"],
  ["italics", "*hello*", "hello", "<em>hello</em>"],
  ["strikethrough", "~~old~~", "old", "<s>old</s>"],
  ["nested emphasis", "***mix***", "mix", "<strong>mix</strong>"],
  ["inline code", "`a < b`", "a < b", "<code>a &lt; b</code>"],
  ["escaped delimiter", "\\*x\\*", "*x*", "<p>*x*</p>"],
  ["entity", "a &amp; b", "a & b", "a &amp; b"],
  ["HTML remains literal", "<b>hello</b>", "<b>hello</b>", "&lt;b&gt;hello&lt;/b&gt;"],
  [
    "link destination",
    "[참고](https://example.com)",
    "참고 (https://example.com)",
    'href="https://example.com"',
  ],
  ["formatted label", "[**hello**](./page)", "hello (./page)", "<strong>hello</strong>"],
  ["empty link label", "[](./page)", "./page", "<p>./page</p>"],
  ["autolink", "<https://example.com>", "https://example.com", '<a href="https://example.com">'],
  ["email", "<a@example.org>", "a@example.org", 'href="mailto:a@example.org"'],
  ["reference", "[doc][d]\n\n[d]: /docs", "doc (/docs)", "<p>doc (/docs)</p>"],
  ["image description", "![**사진**](https://example.com/img)", "사진", "<p>사진</p>"],
  ["escaped image description", "![<img>](image)", "<img>", "&lt;img&gt;"],
  ["bullet list", "* a\n* b", "- a\n- b", "<ul>"],
  ["numbering", "4. a\n5. b", "4. a\n5. b", '<ol start="4">'],
  ["nested list", "- a\n  - b\n- c", "- a\n  - b\n- c", "<li>b</li>"],
  ["task list", "- [x] one\n- [ ] two", "- ☑ one\n- ☐ two", "☑ one"],
  ["literal marker", "[x] text", "[x] text", "[x] text"],
  ["quote", "> a\n> b", "> a\n> b", "<blockquote"],
  ["nested quote", "> > a", "> > a", "<blockquote"],
  ["quote paragraphs", "> one\n>\n> two", "> one\n>\n> two", "<p>two</p>"],
  ["rule", "---", "---", "<hr>"],
  ["empty last column", "|A|B|C|\n|---|---|---|\n|1|2||", "A\tB\tC\n1\t2\t", "<td "],
  ["empty first column", "|A|B|\n|---|---|\n||2|", "A\tB\n\t2", "<th "],
  ["aligned table", "A|B\n:---|---:\n1|2", "A\tB\n1\t2", "text-align:right;border:"],
  ["empty row", "|A|B|\n|---|---|\n|||", "A\tB\n\t", "<table "],
  ["cell formatting", "a|b\n---|---\n**x**|y", "a\tb\nx\ty", "<strong>x</strong>"],
  ["indented code", "    foo\n      bar", "foo\n  bar", "<code>foo\n  bar"],
  ["literal fence", "~~~txt\n  a < b\n\tb\n~~~", "  a < b\n\tb", "a &lt; b"],
  ["code blank line", "~~~\na\n\nb\n~~~", "a\n\nb", "a\n\nb"],
  ["CRLF", "a\r\n\r\nb", "a\n\nb", "<p>b</p>"],
  ["unicode", "🌍 한글", "🌍 한글", "🌍 한글"],
  ["empty", "", "", "</div>"],
];

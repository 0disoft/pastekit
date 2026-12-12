// Compatibility exports for the original editor and its clipboard tests.
export {
  type ClipboardPayload as DcClipboardPayload,
  createClipboardPayload as createDcClipboardPayload,
  copyRichText as copyDcHtml,
  copyRichTextWhenReady as copyDcHtmlWhenReady,
  copyPlainText,
  tryCopyPng,
} from "../clipboard/write";

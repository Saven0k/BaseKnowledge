const sanitizeHtml = require('sanitize-html');

function cleanContent(content) {
  return sanitizeHtml(content, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre', 'code', 'ul', 'ol', 'li', 'a', 'span'],
    allowedAttributes: { a: ['href', 'title', 'target', 'rel'], '*': ['class'] },
    allowedClasses: { '*': ['ql-align-center', 'ql-align-right', 'ql-align-justify', 'ql-indent-*'] },
    allowedSchemes: ['https', 'http', 'mailto'], allowProtocolRelative: false,
    transformTags: { a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }) },
  });
}

function excerpt(content) {
  const spaced = content.replace(/<\/(?:p|div|h[1-6]|li|pre|blockquote|ul|ol)>|<br\s*\/?>/gi, ' ');
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim().slice(0, 220);
}

module.exports = { cleanContent, excerpt };

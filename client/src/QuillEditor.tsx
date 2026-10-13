import { useEffect, useRef } from 'react';
import Quill from 'quill';
import 'quill/dist/quill.snow.css';
export default function QuillEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const wrapper = useRef<HTMLDivElement>(null); const instance = useRef<Quill | null>(null); const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    const target = wrapper.current!; const host = document.createElement('div'); target.append(host);
    const editor = new Quill(host, { theme: 'snow', placeholder: 'Начните с главного. Что читатель должен узнать?', modules: { toolbar: [[{ header: [2, 3, false] }], ['bold', 'italic', 'underline'], [{ list: 'ordered' }, { list: 'bullet' }], ['blockquote', 'code-block', 'link'], ['clean']] } });
    instance.current = editor;
    editor.root.setAttribute('aria-label', 'Содержание материала');
    editor.root.setAttribute('role', 'textbox');
    editor.root.setAttribute('aria-multiline', 'true');
    const changed = () => callback.current(editor.root.innerHTML);
    editor.on('text-change', changed);
    return () => { editor.off('text-change', changed); instance.current = null; target.replaceChildren(); };
  }, []);
  useEffect(() => { if (instance.current && instance.current.root.innerHTML !== value) instance.current.clipboard.dangerouslyPasteHTML(value, 'silent'); }, [value]);
  return <div className="quill-wrapper" ref={wrapper} />;
}

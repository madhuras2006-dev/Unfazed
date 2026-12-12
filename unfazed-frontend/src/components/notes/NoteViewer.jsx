import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

const extensions = [StarterKit.configure({ link: false, codeBlock: false, strike: false })];

/** Read-only rendering through TipTap's schema: unknown tags are dropped, and nothing is injected as raw HTML. */
export default function NoteViewer({ html }) {
  const editor = useEditor({ extensions, content: html || '', editable: false, editorProps: { attributes: { class: 'note-content text-sm leading-relaxed' } } });
  return <EditorContent editor={editor} />;
}

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

// Only formatting the server also allows (it strips everything else). Links are switched off.
const extensions = [StarterKit.configure({ link: false, codeBlock: false, strike: false })];

function ToolbarButton({ label, active, onClick, children, disabled }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} title={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={`rounded-md px-2.5 py-1.5 text-sm font-semibold disabled:opacity-30 ${active ? 'bg-pine-900 text-white' : 'text-pine-900 hover:bg-mist-200'}`}>{children}</button>
  );
}

/** Rich text editor for session notes. Remount it (change its `key`) to load a different note. */
export default function NoteEditor({ value, onChange, disabled = false, editorRef }) {
  const editor = useEditor({
    extensions,
    content: value || '',
    editable: !disabled,
    editorProps: { attributes: { class: 'note-content min-h-[260px] max-w-none rounded-b-lg px-4 py-3 text-sm leading-relaxed focus:outline-none', 'aria-label': 'Note text' } },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
    onCreate: ({ editor: e }) => { if (editorRef) editorRef.current = e; },
  });
  if (!editor) return null;
  const c = () => editor.chain().focus();
  return (
    <div className="rounded-lg border border-mist-200 bg-white focus-within:border-moss-500">
      <div className="flex flex-wrap gap-1 border-b border-mist-200 bg-mist-50 p-1.5" role="toolbar" aria-label="Formatting">
        <ToolbarButton label="Bold" active={editor.isActive('bold')} onClick={() => c().toggleBold().run()}>B</ToolbarButton>
        <ToolbarButton label="Italic" active={editor.isActive('italic')} onClick={() => c().toggleItalic().run()}><em>I</em></ToolbarButton>
        <ToolbarButton label="Heading" active={editor.isActive('heading', { level: 3 })} onClick={() => c().toggleHeading({ level: 3 }).run()}>H</ToolbarButton>
        <ToolbarButton label="Bullet list" active={editor.isActive('bulletList')} onClick={() => c().toggleBulletList().run()}>• List</ToolbarButton>
        <ToolbarButton label="Numbered list" active={editor.isActive('orderedList')} onClick={() => c().toggleOrderedList().run()}>1. List</ToolbarButton>
        <ToolbarButton label="Quote" active={editor.isActive('blockquote')} onClick={() => c().toggleBlockquote().run()}>“ ”</ToolbarButton>
        <span className="mx-1 w-px bg-mist-200" aria-hidden="true" />
        <ToolbarButton label="Undo" disabled={!editor.can().undo()} onClick={() => c().undo().run()}>Undo</ToolbarButton>
        <ToolbarButton label="Redo" disabled={!editor.can().redo()} onClick={() => c().redo().run()}>Redo</ToolbarButton>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

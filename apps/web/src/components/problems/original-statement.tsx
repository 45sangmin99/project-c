import Markdown from 'markdown-to-jsx';

export function OriginalStatement({ text }: { readonly text: string }) {
  return (
    <div className="min-w-0 overflow-x-auto break-words leading-relaxed [&_img]:max-w-full [&_img]:h-auto [&_table]:block [&_table]:overflow-x-auto whitespace-normal [&_h1]:text-inherit [&_h2]:text-inherit [&_h3]:text-inherit [&_h4]:text-inherit [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_h1]:font-bold [&_h2]:font-bold [&_h3]:font-bold [&_h4]:font-semibold [&_h2]:mt-7 [&_h3]:mt-5 [&_h4]:mt-4 [&_p]:my-2 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_pre]:overflow-x-auto [&_pre]:my-3 [&_pre]:text-[0.9em] [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_hr]:my-5 [&_th]:border [&_td]:border [&_th]:p-2 [&_td]:p-2 [&_a]:underline">
      <Markdown
        options={{ disableParsingRawHTML: true, disableAutoLink: true }}
      >
        {text}
      </Markdown>
    </div>
  );
}

import Markdown from 'markdown-to-jsx';
import styles from './coaching-markdown.module.css';

function ImageDescription({ alt }: { readonly alt?: string }) {
  return alt || null;
}

export function CoachingMarkdown({ text }: { readonly text: string }) {
  return (
    <div className={styles.reply}>
      <Markdown
        options={{
          forceBlock: true,
          disableParsingRawHTML: true,
          disableAutoLink: true,
          overrides: { img: ImageDescription },
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

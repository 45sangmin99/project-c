import styles from './site-footer.module.css';

const policies = [
  { id: 'terms', title: '이용약관', url: process.env.SITE_TERMS_URL },
  {
    id: 'privacy',
    title: '개인정보처리방침',
    url: process.env.SITE_PRIVACY_URL ?? '/privacy',
  },
];

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`container text-caption ${styles.content}`}>
        <strong>Sphinx</strong>
        <nav aria-label="정책 및 문의">
          {policies.map(({ id, title, url }) =>
            url ? (
              <a key={id} href={url}>
                {title}
              </a>
            ) : (
              <div key={id}>
                <button type="button" popoverTarget={id}>
                  {title}
                </button>
                <div id={id} popover="auto" className={styles.notice}>
                  <h2>{title}</h2>
                  <p>아직 게시된 문서가 없습니다.</p>
                  <button
                    type="button"
                    popoverTarget={id}
                    popoverTargetAction="hide"
                  >
                    닫기
                  </button>
                </div>
              </div>
            ),
          )}
          {process.env.SITE_CONTACT_URL ? (
            <a href={process.env.SITE_CONTACT_URL}>문의하기</a>
          ) : (
            <div>
              <button type="button" popoverTarget="footer-contact">
                문의하기
              </button>
              <div id="footer-contact" popover="auto" className={styles.notice}>
                <h2>문의하기</h2>
                <p>
                  GitHub에 남긴 문의는 누구나 볼 수 있습니다. 개인정보나 비공개
                  과제 내용은 적지 마세요.
                </p>
                <a
                  href="https://github.com/45sangmin99/project-c/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub Issues 열기
                </a>
                <button
                  type="button"
                  popoverTarget="footer-contact"
                  popoverTargetAction="hide"
                >
                  닫기
                </button>
              </div>
            </div>
          )}
        </nav>
        <p>© 2026 Sphinx. All rights reserved.</p>
      </div>
    </footer>
  );
}

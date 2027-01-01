import { useEffect, useMemo } from 'react';

/** 휴대폰에 있는 사진이나 영상을 보여 줄 주소. 다 쓰면 메모리에서 지운다. */
export function useObjectUrl(file: Blob | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(
    () => () => {
      if (url !== null) {
        URL.revokeObjectURL(url);
      }
    },
    [url],
  );
  return url;
}

import { useObjectUrl } from '../hooks/useObjectUrl';

interface BlobImageProps {
  blob: Blob | null | undefined;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
}

export function BlobImage({ blob, alt, className = '', loading = 'lazy' }: BlobImageProps) {
  const url = useObjectUrl(blob);
  if (!url) return null;
  return <img src={url} alt={alt} className={className} loading={loading} draggable={false} />;
}

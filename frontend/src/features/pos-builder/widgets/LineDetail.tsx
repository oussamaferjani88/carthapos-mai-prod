import { mutedTextStyle } from './styles';

/** What was chosen with a product: under its name, in full, since the kitchen works from it. */
export function LineDetail({ detail }: { readonly detail?: string }) {
  if (!detail) return null;
  return (
    <span className="block" data-testid="line-detail" style={mutedTextStyle({ fontSize: 13, fontWeight: 400, lineHeight: 1.3, whiteSpace: 'normal' })}>
      {detail}
    </span>
  );
}

export default function BrandLabel({ text }: { text: string }) {
  if (!text.toUpperCase().startsWith('APIOAI')) return text
  const wordmark = text.toUpperCase() === 'APIOAI-ART' ? 'APIOAI-ART' : 'APIOAI'
  return <><span className="apioai-wordmark">{wordmark}</span>{text.slice(wordmark.length)}</>
}

export const metadata = {
  title: 'Coordinator Portal | RIJALUL FAJR — DIU CHAPTER',
  description: 'Protected coordinator portal for the RIJALUL FAJR DIU Chapter initiative.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}

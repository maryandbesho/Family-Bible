export default function manifest() {
  return {
    name: 'Family Bible',
    short_name: 'Family Bible',
    description: 'A family Bible reading app',
    start_url: '/',
    display: 'standalone',
    background_color: '#FBF6EA',
    theme_color: '#1B1D24',
    icons: [
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

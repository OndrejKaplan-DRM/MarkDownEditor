import mark from './assets/folio.svg?inline'
import { createRoot } from 'react-dom/client'
import App from './App'
import { connect } from './lib/storage'
import './style.css'

async function start() {
  const favicon = document.createElement('link')
  favicon.rel = 'icon'
  favicon.href = mark
  document.head.append(favicon)
  const storage = await connect().catch(() => null)
  createRoot(document.getElementById('root')!).render(<App storage={storage} />)
}

void start()

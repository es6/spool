import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './ui/global.css'
import { App } from './App'
import { CatalogCredits } from './catalog/CatalogCredits'
import { Home } from './catalog/Home'

const isSamplePage = location.pathname === '/umbra'
document.title = isSamplePage ? 'Umbra · Spool' : 'Spool'
createRoot(document.getElementById('root')!).render(
  isSamplePage ? (
    <App />
  ) : (
    <>
      <Home />
      <CatalogCredits />
    </>
  ),
)

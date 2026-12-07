import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { RotationPage } from './flow/RotationPage'
import { getFlowRoute } from './flow/rotationModel'
import { ArenaPage } from './arena/ArenaPage'
import { getArenaRoute } from './arena/arenaModel'
import './styles.css'

const flowRoute = getFlowRoute(window.location.pathname)
const arenaRoute = getArenaRoute(window.location.pathname)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {arenaRoute
      ? <ArenaPage route={arenaRoute} />
      : flowRoute
        ? <RotationPage mode={flowRoute} />
        : <App />}
  </React.StrictMode>,
)

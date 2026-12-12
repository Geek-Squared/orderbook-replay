import { useState } from 'react'
import './App.css'
import SocketView from './components/SocketView'

function App() {
  const [isView, setView] = useState(false)
  
  return (
    <>
      <button onClick={() => setView(true)}>Show Info</button>
      <button onClick={() => setView(false)}>Close Info</button>
      {isView && <SocketView />}
    </>
  )
}

export default App

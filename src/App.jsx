import { useEffect, useState } from 'react'
import { Gamepad2, Users, Plus, ArrowRight, Sparkles, Trophy, Settings2, Copy, Check, X, Ticket, MessagesSquare, Spade, LogOut, Crown } from 'lucide-react'
import { supabase } from './lib/supabase'

const games = [
  { name: 'Bingo', desc: 'Eyes down. Good luck, everyone.', tag: 'READY TO PLAY', Icon: Ticket, tone: 'gold', ready: true },
  { name: 'Family Feud', desc: 'Survey says… bring your best answers.', tag: 'FAMILY FAVORITE', Icon: MessagesSquare, tone: 'coral' },
  { name: 'Blackjack', desc: 'Take a seat and try your luck.', tag: 'AT THE TABLE', Icon: Spade, tone: 'mint' },
]

export default function App() {
  const [modal, setModal] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [room, setRoom] = useState(null)
  const [players, setPlayers] = useState([])
  const [userId, setUserId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      let session = data.session
      if (!session) {
        const result = await supabase.auth.signInAnonymously()
        if (result.error) setNotice('Could not start a guest session: ' + result.error.message)
        session = result.data.session
      }
      if (session?.user) setUserId(session.user.id)
    })
  }, [])

  async function loadRoom(roomId) {
    const { data: roomData, error: roomError } = await supabase.from('rooms').select('*').eq('id', roomId).single()
    if (roomError) throw roomError
    const { data: people, error: peopleError } = await supabase.from('room_players').select('*').eq('room_id', roomId).order('joined_at')
    if (peopleError) throw peopleError
    setRoom(roomData)
    setPlayers(people || [])
    setModal('')
  }

  async function createRoom() {
    if (!name.trim()) { setNotice('Enter your name first.'); return }
    setBusy(true); setNotice('')
    try {
      const { data, error } = await supabase.rpc('create_room', { p_display_name: name.trim() })
      if (error) throw error
      await loadRoom(data[0].room_id)
    } catch (error) { setNotice(error.message || 'Could not create the room.') }
    finally { setBusy(false) }
  }

  async function joinRoom() {
    if (!name.trim() || code.trim().length !== 4) { setNotice('Enter your name and the 4-character room code.'); return }
    setBusy(true); setNotice('')
    try {
      const { data, error } = await supabase.rpc('join_room', { p_code: code.trim(), p_display_name: name.trim() })
      if (error) throw error
      await loadRoom(data[0].room_id)
    } catch (error) { setNotice(error.message || 'Could not join that room.') }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (!room?.id) return
    const channel = supabase.channel('room-' + room.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: 'room_id=eq.' + room.id }, () => {
        supabase.from('room_players').select('*').eq('room_id', room.id).order('joined_at').then(({ data }) => setPlayers(data || []))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'id=eq.' + room.id }, ({ new: updated }) => setRoom(updated))
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [room?.id])

  async function copyCode() {
    try { await navigator.clipboard.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500) }
    catch { setNotice('Copy is unavailable in this browser.') }
  }

  async function leaveRoom() {
    // Removing a player is handled by the database membership cleanup in a later step.
    setRoom(null); setPlayers([]); setNotice('You left the lobby. Your guest session remains active.')
  }

  const isHost = room && room.host_id === userId

  if (room) return <main className="shell">
    <header className="top"><a className="brand"><span className="brand-icon"><Gamepad2 /></span>GAME<span>ROOM</span></a><button className="leave" onClick={leaveRoom}><LogOut /> Leave room</button></header>
    <section className="lobby">
      <div className="eyebrow"><Sparkles /> GAME NIGHT IS ON</div>
      <h1>You're in the <em>room.</em></h1>
      <p>Share the code and wait for everyone to arrive.</p>
      <div className="lobby-code"><div><small>ROOM CODE</small><strong>{room.code}</strong></div><button className="secondary" onClick={copyCode}>{copied ? <Check /> : <Copy />}{copied ? 'Copied' : 'Copy code'}</button></div>
      <section className="players-panel"><div className="section-head"><div><div className="eyebrow">AT THE TABLE</div><h2>Players <span className="player-count">{players.length}</span></h2></div>{isHost && <span className="host-badge"><Crown /> YOU'RE HOST</span>}</div>
        <div className="player-list">{players.map((player, index) => <div className="player-row" key={player.id}><span className="avatar">{player.display_name.slice(0,1).toUpperCase()}</span><strong>{player.display_name}{player.user_id === userId ? ' (You)' : ''}</strong>{player.is_host && <span className="host-label"><Crown /> HOST</span>}<small>PLAYER {index + 1}</small></div>)}</div>
      </section>
      <div className="lobby-wait"><span className="pulse-dot" /> Waiting for the host to start the game…</div>
      {isHost && <div className="host-next"><strong>You're running game night.</strong><span>Game selection and start controls are the next piece we're adding.</span></div>}
    </section>
    {notice && <div className="toast">{notice}<button onClick={() => setNotice('')}><X /></button></div>}
  </main>

  return <main className="shell">
    <header className="top"><a className="brand"><span className="brand-icon"><Gamepad2 /></span>GAME<span>ROOM</span></a><div className="top-note"><i /> FAMILY GAME NIGHT <button aria-label="Settings"><Settings2 /></button></div></header>
    <section className="hero"><div className="hero-copy"><div className="eyebrow"><Sparkles /> THE FAMILY PLAYGROUND</div><h1>Good times.<br /><em>Great company.</em></h1><p>Everyone's invited. Pick a game, bring the family together, and let the fun begin.</p><div className="actions"><button className="primary" onClick={() => { setModal('create'); setNotice('') }}><Plus />Create a room</button><button className="secondary" onClick={() => { setModal('join'); setNotice('') }}><Users />Join a room</button></div></div><div className="art"><div className="ring r1" /><div className="ring r2" /><b className="chip c1">B</b><b className="chip c2">7</b><b className="chip c3">♠</b><div className="center"><Gamepad2 /><small>LET'S PLAY</small></div><span className="star s1">✦</span><span className="star s2">✧</span></div></section>
    <section className="games"><div className="section-head"><div><div className="eyebrow">CHOOSE YOUR ADVENTURE</div><h2>The game room</h2></div><span className="count">03 GAMES <b>·</b> GROWING</span></div><div className="grid">{games.map(g => <article className={'card ' + g.tone} key={g.name}><div className="card-head"><span>{g.tag}</span><ArrowRight /></div><div className="game-icon"><g.Icon /></div><h3>{g.name}</h3><p>{g.desc}</p><div className="card-foot"><span className={g.ready ? 'ready' : 'soon'}><i />{g.ready ? 'Available' : 'Coming soon'}</span><button aria-label={'Open ' + g.name} onClick={() => g.ready ? (setModal('create'), setNotice('')) : setNotice(g.name + ' will be added after Bingo.')}><ArrowRight /></button></div></article>)}</div></section>
    <footer><div><Gamepad2 /> GAME ROOM <small>MADE FOR FAMILY GAME NIGHT</small></div><span><Trophy /> MORE GAMES, MORE MEMORIES</span></footer>
    {notice && <div className="toast">{notice}<button onClick={() => setNotice('')}><X /></button></div>}
    {modal && <div className="backdrop" onClick={() => setModal('')}><section className="modal" onClick={e => e.stopPropagation()}><button className="close" onClick={() => setModal('')}><X /></button><div className="modal-icon">{modal === 'join' ? <Users /> : <Plus />}</div><div className="eyebrow">{modal === 'join' ? 'YOU’RE INVITED' : 'START THE FUN'}</div><h2>{modal === 'join' ? 'Join a room' : 'Create a room'}</h2><p>{modal === 'join' ? 'Enter the room code your host shared with you.' : 'Choose your name and create a room for game night.'}</p><label>Your name<input value={name} onChange={e => setName(e.target.value)} placeholder="What should we call you?" maxLength={22} /></label>{modal === 'join' && <label>Room code<input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,4))} placeholder="e.g. A7K2" maxLength={4} /></label>}<button className="primary full" disabled={busy || !userId} onClick={modal === 'create' ? createRoom : joinRoom}>{busy ? 'Please wait…' : !userId ? 'Connecting…' : modal === 'create' ? 'Create room' : 'Join room'}<ArrowRight /></button>{notice && <div className="error">{notice}</div>}</section></div>}
  </main>
}

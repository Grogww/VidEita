import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Loader } from 'lucide-react'

export default function ConfirmDialog({ titulo, mensagem, confirmarLabel = 'Confirmar', perigo, carregando, onConfirm, onCancel }) {
  useEffect(() => {
    const fecharComEsc = e => e.key === 'Escape' && !carregando && onCancel()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', fecharComEsc)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', fecharComEsc)
    }
  }, [onCancel, carregando])

  const cor = perigo ? 'var(--danger)' : 'var(--brand)'

  return createPortal(
    <div onClick={() => !carregando && onCancel()} style={{ position:'fixed', inset:0, zIndex:6000, background:'rgba(26,18,41,.6)', display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div role="alertdialog" aria-modal="true" aria-label={titulo} className="fade-up" onClick={e => e.stopPropagation()} style={{ width:'min(420px, 100%)', background:'var(--bg2)', borderRadius:16, boxShadow:'var(--shadow-lg)', padding:24, fontFamily:'var(--font-body)' }}>
        <div style={{ display:'flex', gap:14, alignItems:'flex-start', marginBottom:22 }}>
          <span style={{ flexShrink:0, width:40, height:40, borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', background:perigo ? '#FEE2E2' : 'var(--brand-dim)', color:cor }}>
            <AlertTriangle size={20}/>
          </span>
          <div>
            <p style={{ fontFamily:'var(--font-display)', fontWeight:700, fontSize:17, marginBottom:6 }}>{titulo}</p>
            <p style={{ fontSize:14, color:'var(--text2)', lineHeight:1.55 }}>{mensagem}</p>
          </div>
        </div>
        <div style={{ display:'flex', justifyContent:'flex-end', gap:10 }}>
          <button onClick={onCancel} disabled={carregando} style={{ ...btn, background:'transparent', border:'1px solid var(--border2)', color:'var(--text2)' }}>
            Cancelar
          </button>
          <button onClick={onConfirm} disabled={carregando} autoFocus style={{ ...btn, background:cor, border:`1px solid ${cor}`, color:'white', display:'flex', alignItems:'center', gap:6 }}>
            {carregando && <Loader size={14} style={{ animation:'spin .8s linear infinite' }}/>}
            {carregando ? 'Aguarde...' : confirmarLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

const btn = { padding:'9px 18px', borderRadius:9, fontSize:14, fontWeight:600, cursor:'pointer', fontFamily:'var(--font-body)' }

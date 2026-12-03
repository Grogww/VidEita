import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, Tag, User, Clock, MapPin, Flag, ExternalLink, Circle } from 'lucide-react'

const CAT_EMOJI = { buraco:'🕳️', lixo:'🗑️', iluminacao:'💡', calcada:'🚶', sinalizacao:'🚧', esgoto:'💧', outro:'📍' }
const PRIORIDADES = { baixa:'Baixa', media:'Média', alta:'Alta', urgente:'Urgente' }

export default function ReportDetailModal({ report, statusCfg, onClose }) {
  useEffect(() => {
    const fecharComEsc = e => e.key === 'Escape' && onClose()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', fecharComEsc)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', fecharComEsc)
    }
  }, [onClose])

  const cfg = statusCfg[report.status] || statusCfg.pendente
  const criadoEm = new Date(report.criado_em)
  const protocolo = `#VB-${criadoEm.getFullYear()}-${report.id.substring(0,5).toUpperCase()}`
  const endereco = [report.endereco_texto, report.numero, report.complemento, report.bairro && `Bairro ${report.bairro}`].filter(Boolean).join(', ')

  return createPortal(
    <div onClick={onClose} style={{ position:'fixed', inset:0, zIndex:6000, background:'rgba(26,18,41,.6)', display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div role="dialog" aria-modal="true" aria-label={report.titulo} onClick={e => e.stopPropagation()} style={{ width:'min(760px, 100%)', maxHeight:'calc(100dvh - 32px)', overflowY:'auto', background:'var(--bg2)', borderRadius:16, boxShadow:'var(--shadow-lg)', fontFamily:'var(--font-body)' }}>
        <div style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'18px 20px', borderBottom:'1px solid var(--border)' }}>
          <span style={{ fontSize:26, flexShrink:0 }}>{CAT_EMOJI[report.categoria] || '📍'}</span>
          <div style={{ flex:1, minWidth:0 }}>
            <p style={{ fontFamily:'var(--font-display)', fontWeight:700, fontSize:17, lineHeight:1.3, marginBottom:6 }}>{report.titulo}</p>
            <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
              <span style={{ display:'inline-flex', alignItems:'center', gap:4, fontSize:11, fontWeight:700, padding:'3px 10px', background:cfg.bg, color:cfg.color, borderRadius:99 }}>
                <Circle size={5} fill={cfg.color} stroke="none"/> {cfg.label}
              </span>
              <span style={{ fontSize:12, color:'var(--text3)', fontFamily:'var(--font-display)' }}>{protocolo}</span>
            </div>
          </div>
          <button onClick={onClose} aria-label="Fechar" style={{ background:'none', border:'none', cursor:'pointer', color:'var(--text3)', padding:4, flexShrink:0 }}>
            <X size={20}/>
          </button>
        </div>

        {report.imagem_url && (
          <div style={{ background:'#1A1229', position:'relative' }}>
            <img src={report.imagem_url} alt={report.titulo} style={{ display:'block', width:'100%', maxHeight:'60vh', objectFit:'contain' }}/>
            <a href={report.imagem_url} target="_blank" rel="noreferrer" style={{ position:'absolute', right:10, bottom:10, display:'inline-flex', alignItems:'center', gap:5, fontSize:12, fontWeight:600, padding:'6px 10px', borderRadius:8, background:'rgba(255,255,255,.92)', color:'var(--brand)', textDecoration:'none' }}>
              <ExternalLink size={12}/> Ver em tamanho real
            </a>
          </div>
        )}

        <div style={{ padding:'18px 20px', display:'flex', flexDirection:'column', gap:14 }}>
          {report.descricao && <p style={{ fontSize:14, color:'var(--text2)', lineHeight:1.6, whiteSpace:'pre-line' }}>{report.descricao}</p>}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))', gap:10 }}>
            <Info icon={<Tag size={13}/>} label="Categoria" text={report.categoria}/>
            {report.prioridade && <Info icon={<Flag size={13}/>} label="Prioridade" text={PRIORIDADES[report.prioridade] || report.prioridade}/>}
            <Info icon={<Clock size={13}/>} label="Registrada em" text={criadoEm.toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short' })}/>
            {report.autor && <Info icon={<User size={13}/>} label="Autor" text={report.autor.nome}/>}
            <Info icon={<MapPin size={13}/>} label="Localização" text={endereco || `${Number(report.latitude).toFixed(5)}, ${Number(report.longitude).toFixed(5)}`}/>
            {report.ponto_referencia && <Info icon={<MapPin size={13}/>} label="Ponto de referência" text={report.ponto_referencia}/>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

function Info({ icon, label, text }) {
  return (
    <div style={{ display:'flex', gap:8, alignItems:'flex-start', padding:'10px 12px', background:'var(--bg3)', borderRadius:10 }}>
      <span style={{ color:'var(--brand)', marginTop:2 }}>{icon}</span>
      <div style={{ minWidth:0 }}>
        <p style={{ fontSize:10, fontWeight:700, color:'var(--text3)', letterSpacing:.4, textTransform:'uppercase', marginBottom:2 }}>{label}</p>
        <p style={{ fontSize:13, color:'var(--text)', textTransform:label === 'Categoria' ? 'capitalize' : 'none', overflowWrap:'anywhere' }}>{text}</p>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader, Plus, Search } from 'lucide-react'
import toast from 'react-hot-toast'
import Navbar from '../components/ui/Navbar'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { usuariosApi } from '../services/api'

const PERFIL = { user:'Cidadão', orgao:'Órgão', admin:'Admin' }

export default function AdminUsuariosPage() {
  const [usuarios, setUsuarios] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [confirmando, setConfirmando] = useState(null)
  const [alterando, setAlterando] = useState(false)
  const [busca, setBusca]   = useState('')
  const [perfil, setPerfil] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    usuariosApi.listar()
      .then(({ data }) => setUsuarios(data.data.usuarios))
      .catch(() => toast.error('Não foi possível carregar os usuários'))
      .finally(() => setCarregando(false))
  }, [])

  const termo = busca.trim().toLowerCase()
  const filtrados = usuarios.filter(u =>
    (!termo || u.nome.toLowerCase().includes(termo) || u.email.toLowerCase().includes(termo)) &&
    (!perfil || u.role === perfil) &&
    (!status || String(u.ativo) === status)
  )

  const alternar = async () => {
    const u = confirmando
    setAlterando(true)
    try {
      await usuariosApi.alterarStatus(u.id, !u.ativo)
      setUsuarios(lista => lista.map(x => x.id === u.id ? { ...x, ativo: !u.ativo } : x))
      toast.success(u.ativo ? 'Usuário inativado' : 'Usuário reativado')
      setConfirmando(null)
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Erro ao alterar o status')
    } finally { setAlterando(false) }
  }

  return (
    <div style={{ minHeight:'100vh', background:'var(--bg)' }}>
      <Navbar />
      <div className="fade-up" style={{ maxWidth:1080, margin:'0 auto', padding:'40px 24px' }}>
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'flex-end', justifyContent:'space-between', gap:16, marginBottom:24 }}>
          <div>
            <h1 style={{ fontFamily:'var(--font-display)', fontSize:26, fontWeight:800, letterSpacing:'-0.5px', marginBottom:4 }}>Usuários</h1>
            <p style={{ color:'var(--text3)', fontSize:14 }}>Contas inativas não entram no sistema. As ocorrências delas continuam no mapa.</p>
          </div>
          <Link to="/admin/orgaos" style={{ display:'flex', alignItems:'center', gap:6, padding:'9px 16px', borderRadius:9, fontSize:14, fontWeight:600, color:'white', background:'var(--brand)', whiteSpace:'nowrap' }}>
            <Plus size={15}/> Nova conta de órgão
          </Link>
        </div>

        <div style={{ display:'flex', flexWrap:'wrap', gap:10, marginBottom:16 }}>
          <div style={{ position:'relative', flex:'1 1 260px' }}>
            <Search size={15} style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', color:'var(--text3)' }}/>
            <input placeholder="Buscar por nome ou e-mail" value={busca} onChange={e => setBusca(e.target.value)} style={{ ...inp, paddingLeft:34 }}/>
          </div>
          <select value={perfil} onChange={e => setPerfil(e.target.value)} style={{ ...inp, flex:'0 1 170px' }}>
            <option value="">Todos os perfis</option>
            {Object.entries(PERFIL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select value={status} onChange={e => setStatus(e.target.value)} style={{ ...inp, flex:'0 1 170px' }}>
            <option value="">Todos os status</option>
            <option value="true">Ativos</option>
            <option value="false">Inativos</option>
          </select>
        </div>

        <div style={{ background:'var(--bg2)', border:'1px solid var(--border)', borderRadius:14, overflowX:'auto' }}>
          {carregando ? (
            <p style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:8, padding:40, color:'var(--text3)', fontSize:14 }}>
              <Loader size={16} style={{ animation:'spin .8s linear infinite' }}/> Carregando...
            </p>
          ) : (
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:14, minWidth:760 }}>
              <thead>
                <tr style={{ textAlign:'left', color:'var(--text2)', fontSize:11, letterSpacing:'.4px' }}>
                  {['NOME', 'E-MAIL', 'PERFIL', 'ÓRGÃO', 'CADASTRO', 'STATUS', ''].map((h, i) => <th key={i} style={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {filtrados.map(u => (
                  <tr key={u.id} style={{ borderTop:'1px solid var(--border)', opacity:u.ativo ? 1 : .6 }}>
                    <td style={{ ...td, fontWeight:600 }}>{u.nome}</td>
                    <td style={{ ...td, color:'var(--text2)' }}>{u.email}</td>
                    <td style={td}>{PERFIL[u.role] || u.role}</td>
                    <td style={{ ...td, color:'var(--text2)' }} title={u.orgao_nome || ''}>{u.orgao_sigla || '—'}</td>
                    <td style={{ ...td, color:'var(--text2)' }}>{new Date(u.criado_em).toLocaleDateString('pt-BR')}</td>
                    <td style={td}>
                      <span style={{ fontSize:12, fontWeight:600, padding:'3px 10px', borderRadius:99, background:u.ativo ? '#DCFCE7' : '#FEE2E2', color:u.ativo ? '#15803D' : '#B91C1C' }}>
                        {u.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td style={{ ...td, textAlign:'right' }}>
                      {u.role !== 'admin' && (
                        <button onClick={() => setConfirmando(u)} style={{ padding:'6px 12px', fontSize:12, fontWeight:600, borderRadius:8, cursor:'pointer', fontFamily:'var(--font-body)', background:'transparent', border:`1px solid ${u.ativo ? 'var(--danger)' : 'var(--brand-border)'}`, color:u.ativo ? 'var(--danger)' : 'var(--brand)' }}>
                          {u.ativo ? 'Inativar' : 'Reativar'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!filtrados.length && (
                  <tr><td colSpan={7} style={{ ...td, textAlign:'center', color:'var(--text3)', padding:32 }}>Nenhum usuário encontrado</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
        {!carregando && (
          <p style={{ fontSize:12, color:'var(--text3)', marginTop:10 }}>{filtrados.length} de {usuarios.length} usuários</p>
        )}
      </div>

      {confirmando && (
        <ConfirmDialog
          titulo={confirmando.ativo ? 'Inativar conta' : 'Reativar conta'}
          mensagem={confirmando.ativo
            ? `${confirmando.nome} não conseguirá mais entrar no sistema e perderá o acesso imediatamente. As ocorrências da conta continuam no mapa.`
            : `${confirmando.nome} voltará a ter acesso ao sistema.`}
          confirmarLabel={confirmando.ativo ? 'Inativar' : 'Reativar'}
          perigo={confirmando.ativo}
          carregando={alterando}
          onConfirm={alternar}
          onCancel={() => setConfirmando(null)}
        />
      )}
    </div>
  )
}

const inp = { width:'100%', padding:'10px 13px', background:'var(--bg2)', border:'1px solid var(--border2)', borderRadius:9, color:'var(--text)', fontSize:14, outline:'none', fontFamily:'var(--font-body)' }
const th  = { padding:'12px 16px', fontWeight:600 }
const td  = { padding:'12px 16px', whiteSpace:'nowrap' }

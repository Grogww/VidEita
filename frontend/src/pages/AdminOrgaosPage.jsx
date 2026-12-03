import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader, Building2, ArrowLeft } from 'lucide-react'
import toast from 'react-hot-toast'
import Navbar from '../components/ui/Navbar'
import { orgaosApi } from '../services/api'

const CAT_LABEL = { buraco:'Buraco', lixo:'Lixo', iluminacao:'Iluminação', calcada:'Calçada', sinalizacao:'Sinalização', esgoto:'Esgoto', outro:'Outro' }
const VAZIO = { nome:'', email:'', senha:'', orgao_id:'' }

export default function AdminOrgaosPage() {
  const [orgaos, setOrgaos]   = useState([])
  const [form, setForm]       = useState(VAZIO)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    orgaosApi.listar()
      .then(({ data }) => setOrgaos(data.data.orgaos))
      .catch(() => toast.error('Não foi possível carregar os órgãos'))
  }, [])

  const set = (campo) => (e) => setForm(f => ({ ...f, [campo]: e.target.value }))
  const selecionado = orgaos.find(o => String(o.id) === form.orgao_id)

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      await orgaosApi.criarConta({ ...form, orgao_id: Number(form.orgao_id) })
      toast.success('Conta do órgão criada!')
      setForm(VAZIO)
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Erro ao criar a conta')
    } finally { setLoading(false) }
  }

  return (
    <div style={{ minHeight:'100vh', background:'var(--bg)' }}>
      <Navbar />
      <div className="fade-up" style={{ maxWidth:480, margin:'0 auto', padding:'40px 24px' }}>
        <Link to="/admin/usuarios" style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:13, color:'var(--text3)', marginBottom:16 }}>
          <ArrowLeft size={14}/> Voltar para usuários
        </Link>
        <h1 style={{ fontFamily:'var(--font-display)', fontSize:26, fontWeight:800, letterSpacing:'-0.5px', marginBottom:4 }}>
          Contas de órgãos
        </h1>
        <p style={{ color:'var(--text3)', fontSize:14, marginBottom:28 }}>
          Crie o acesso de um órgão público. Ele verá e atualizará só as ocorrências das categorias que atende.
        </p>

        <form onSubmit={submit} style={{ background:'var(--bg2)', border:'1px solid var(--border)', borderRadius:14, padding:24 }}>
          <Field label="Órgão">
            <select value={form.orgao_id} onChange={set('orgao_id')} required style={inp}>
              <option value="" disabled>Selecione o órgão</option>
              {orgaos.map(o => <option key={o.id} value={o.id}>{o.sigla} — {o.nome}</option>)}
            </select>
            {selecionado && (
              <p style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, color:'var(--text3)', marginTop:6 }}>
                <Building2 size={12}/> Categorias: {selecionado.categorias.map(c => CAT_LABEL[c] || c).join(', ') || 'nenhuma'}
              </p>
            )}
          </Field>
          <Field label="Nome da conta">
            <input type="text" placeholder="Equipe CELESC" value={form.nome} onChange={set('nome')} required style={inp}/>
          </Field>
          <Field label="E-mail">
            <input type="email" placeholder="equipe@orgao.gov.br" value={form.email} onChange={set('email')} required style={inp}/>
          </Field>
          <Field label="Senha inicial" last>
            <input type="text" placeholder="Mínimo 6 caracteres" value={form.senha} onChange={set('senha')} required minLength={6} style={inp}/>
          </Field>

          <button type="submit" disabled={loading} style={{ width:'100%', marginTop:24, padding:'13px 0', background:loading?'var(--surface)':'var(--brand)', color:loading?'var(--text3)':'white', border:'none', borderRadius:10, fontFamily:'var(--font-body)', fontSize:15, fontWeight:600, cursor:loading?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:8 }}>
            {loading && <Loader size={16} style={{ animation:'spin .8s linear infinite' }}/>}
            {loading ? 'Aguarde...' : 'Criar conta do órgão'}
          </button>
        </form>
      </div>
    </div>
  )
}

function Field({ label, children, last }) {
  return (
    <div style={{ marginBottom:last?0:16 }}>
      <label style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text2)', marginBottom:6, letterSpacing:'.4px' }}>{label.toUpperCase()}</label>
      {children}
    </div>
  )
}
const inp = { width:'100%', padding:'11px 13px', background:'var(--bg2)', border:'1px solid var(--border2)', borderRadius:9, color:'var(--text)', fontSize:14, outline:'none', fontFamily:'var(--font-body)' }

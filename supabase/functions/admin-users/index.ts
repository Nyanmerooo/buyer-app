// Edge Function quản lý người dùng. Dán vào Supabase > Edge Functions > tên "admin-users".
// Chỉ admin gọi được. Dùng khóa service_role (có sẵn trong môi trường function, KHÔNG đưa vào code web).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const ROLES = ['admin', 'purchaser', 'receiver']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function translate(message: string, code?: string) {
  if (code === 'email_exists' || /already been registered/i.test(message)) return 'Tên đăng nhập đã tồn tại'
  if (code === 'weak_password' || /password/i.test(message)) return 'Mật khẩu quá yếu hoặc không hợp lệ'
  return message
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // Xác thực người gọi bằng phiên đăng nhập của họ, rồi kiểm tra vai trò admin.
    const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: who, error: whoErr } = await caller.auth.getUser()
    if (whoErr || !who.user) return json({ error: 'Chưa đăng nhập' }, 401)
    const { data: role } = await caller.rpc('my_role')
    if (role !== 'admin') return json({ error: 'Chỉ admin mới được quản lý người dùng' }, 403)
    const me = who.user.id

    const admin = createClient(url, service)
    const body = await req.json()
    const audit = (action: string, target: string | null, detail: Record<string, unknown> = {}) =>
      admin.from('admin_audit').insert({ actor_id: me, action, target_id: target, detail })

    // Số admin đang hoạt động, không tính người bị khóa / đổi vai trò.
    const otherActiveAdmins = async (excludeId: string) => {
      const { count } = await admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin')
        .eq('active', true)
        .neq('id', excludeId)
      return count ?? 0
    }

    switch (body.action) {
      case 'list': {
        const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
        if (error) return json({ error: error.message }, 400)
        const { data: profs } = await admin.from('profiles').select('id, full_name, role, active, created_at')
        const byId = new Map((profs ?? []).map((p) => [p.id, p]))
        const users = list.users.map((u) => ({
          id: u.id,
          email: u.email,
          last_sign_in_at: u.last_sign_in_at,
          full_name: byId.get(u.id)?.full_name ?? '',
          role: byId.get(u.id)?.role ?? null,
          active: byId.get(u.id)?.active ?? false,
          created_at: u.created_at,
        }))
        return json({ users })
      }

      case 'create': {
        const { email, password, full_name, role: newRole } = body
        if (!EMAIL_RE.test(email ?? '')) return json({ error: 'Tên đăng nhập không hợp lệ' }, 400)
        if (typeof password !== 'string' || password.length < 8) return json({ error: 'Mật khẩu tối thiểu 8 ký tự' }, 400)
        if (!ROLES.includes(newRole)) return json({ error: 'Vai trò không hợp lệ' }, 400)
        if (!String(full_name ?? '').trim()) return json({ error: 'Vui lòng nhập họ tên' }, 400)

        const { data, error } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: String(full_name).trim(), must_change_password: true },
        })
        if (error) return json({ error: translate(error.message, error.code) }, 400)
        const { error: pErr } = await admin
          .from('profiles')
          .upsert({ id: data.user.id, full_name: String(full_name).trim(), role: newRole, active: true })
        if (pErr) return json({ error: pErr.message }, 400)
        await audit('create_user', data.user.id, { email, role: newRole })
        return json({ id: data.user.id })
      }

      case 'update': {
        const { user_id, full_name, role: newRole } = body
        if (!ROLES.includes(newRole)) return json({ error: 'Vai trò không hợp lệ' }, 400)
        if (!String(full_name ?? '').trim()) return json({ error: 'Vui lòng nhập họ tên' }, 400)
        const { data: cur } = await admin.from('profiles').select('role, active').eq('id', user_id).maybeSingle()
        if (!cur) return json({ error: 'Không tìm thấy người dùng' }, 404)
        if (cur.role === 'admin' && newRole !== 'admin' && cur.active && (await otherActiveAdmins(user_id)) === 0) {
          return json({ error: 'Phải còn ít nhất một admin đang hoạt động' }, 400)
        }
        if (user_id === me && newRole !== 'admin') return json({ error: 'Không thể tự bỏ quyền admin của chính mình' }, 400)
        const { error } = await admin.from('profiles').update({ full_name: String(full_name).trim(), role: newRole }).eq('id', user_id)
        if (error) return json({ error: error.message }, 400)
        await audit('update_user', user_id, { role_before: cur.role, role_after: newRole })
        return json({ ok: true })
      }

      case 'set_active': {
        const { user_id, active } = body
        if (typeof active !== 'boolean') return json({ error: 'Thiếu trạng thái' }, 400)
        if (user_id === me) return json({ error: 'Không thể khóa chính mình' }, 400)
        const { data: cur } = await admin.from('profiles').select('role, active').eq('id', user_id).maybeSingle()
        if (!cur) return json({ error: 'Không tìm thấy người dùng' }, 404)
        if (!active && cur.role === 'admin' && cur.active && (await otherActiveAdmins(user_id)) === 0) {
          return json({ error: 'Phải còn ít nhất một admin đang hoạt động' }, 400)
        }
        const { error } = await admin.from('profiles').update({ active }).eq('id', user_id)
        if (error) return json({ error: error.message }, 400)
        // Khóa luôn đăng nhập ở Supabase Auth; quyền dữ liệu đã mất ngay nhờ profiles.active.
        await admin.auth.admin.updateUserById(user_id, { ban_duration: active ? 'none' : '876000h' })
        await audit(active ? 'unlock_user' : 'lock_user', user_id)
        return json({ ok: true })
      }

      case 'reset_password': {
        const { user_id, password } = body
        if (typeof password !== 'string' || password.length < 8) return json({ error: 'Mật khẩu tối thiểu 8 ký tự' }, 400)
        const { error } = await admin.auth.admin.updateUserById(user_id, { password, user_metadata: { must_change_password: true } })
        if (error) return json({ error: translate(error.message, error.code) }, 400)
        await audit('reset_password', user_id)
        return json({ ok: true })
      }

      default:
        return json({ error: 'Thao tác không hợp lệ' }, 400)
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Lỗi không xác định' }, 500)
  }
})

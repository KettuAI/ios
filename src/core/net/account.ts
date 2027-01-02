import { sha256 } from '@noble/hashes/sha2.js'
import * as SecureStore from 'expo-secure-store'
import * as WebBrowser from 'expo-web-browser'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { ACCOUNT_URL, AccountApi, clientInfo, type TokenSet } from '@shared/account-api'
import { encodeRelayBytes } from '@shared/remote/relay'
import { currentLanguage, t } from '@/i18n'
import { APP_VERSION, client, deviceName } from './device'

const kind = Platform.OS === 'android' ? 'android' : 'ios'
const CLIENT = `kettu-${kind}`
const REDIRECT = `sh.kettu.${kind}:/signin/callback`
const KEY = 'kettu.account'

export interface Profile {
  id: string
  email: string
  name: string | null
  avatarUrl: string | null
}
interface Kept {
  refreshToken: string
  profile: Profile
}
interface AccountState {
  ready: boolean
  profile: Profile | null
  busy: boolean
  error: string | null
}
export const useAccount = create<AccountState>(() => ({
  ready: false,
  profile: null,
  busy: false,
  error: null,
}))

const api = new AccountApi(ACCOUNT_URL, (url, init) => fetch(url, init) as Promise<Response>)
let kept: Kept | null = null
let access: { token: string; until: number } | null = null
let relay: { token: string; until: number } | null = null
let refreshing: Promise<string | null> | null = null
const changed = new Set<() => void>()
/** Told when the sign-in starts or ends, so computers are dialled again. */
export const onAccount = (listener: () => void) => void changed.add(listener)
const tell = () => changed.forEach((l) => l())

const keep = async (next: Kept | null) => {
  kept = next
  if (next)
    await SecureStore.setItemAsync(KEY, JSON.stringify(next), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    })
  else await SecureStore.deleteItemAsync(KEY)
}

export async function loadAccount(): Promise<void> {
  try {
    const text = await SecureStore.getItemAsync(KEY)
    kept = text ? (JSON.parse(text) as Kept) : null
  } catch {
    kept = null
  }
  useAccount.setState({ ready: true, profile: kept?.profile ?? null })
}

export const accountId = () => kept?.profile.id ?? null

const random = () => encodeRelayBytes(crypto.getRandomValues(new Uint8Array(32)))

const take = async (tokens: TokenSet, profile?: Profile) => {
  access = { token: tokens.accessToken, until: tokens.accessExpiresAt }
  const who = profile ?? kept?.profile
  if (who) await keep({ refreshToken: tokens.refreshToken, profile: who })
}

/** The website signs the user in, in the system's own sign-in sheet; this app sees no password. */
export async function signIn(): Promise<void> {
  const verifier = random()
  const state = random()
  const challenge = encodeRelayBytes(sha256(new TextEncoder().encode(verifier)))
  const info = clientInfo({
    kind,
    name: deviceName,
    os: client.platform,
    arch: 'arm64',
    version: APP_VERSION,
  } as never)
  const query = [
    ['client_id', CLIENT],
    ['redirect_uri', REDIRECT],
    ['code_challenge', challenge],
    ['code_challenge_method', 'S256'],
    ['state', state],
    ['client_info', JSON.stringify(info)],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')
  useAccount.setState({ busy: true, error: null })
  try {
    const result = await WebBrowser.openAuthSessionAsync(
      `${ACCOUNT_URL}/${currentLanguage() === 'en' ? 'en' : 'zh-CN'}/signin/app/?${query}`,
      REDIRECT,
    )
    if (result.type !== 'success') return
    const answer = new Map(
      (result.url.split('?')[1] ?? '')
        .split('#')[0]!
        .split('&')
        .map((part) => {
          const [k, v = ''] = part.split('=')
          return [k, decodeURIComponent(v)] as const
        }),
    )
    const code = answer.get('code')
    if (!code || answer.get('state') !== state)
      throw new Error(answer.get('error') ?? t('The sign-in did not finish'))
    const tokens = await api.exchangeCode({
      code,
      redirectUri: REDIRECT,
      verifier,
      clientId: CLIENT,
    })
    const me = await api.me(tokens.accessToken)
    await take(tokens, me.account)
    useAccount.setState({ profile: me.account })
    tell()
  } catch (error) {
    useAccount.setState({ error: error instanceof Error ? error.message : String(error) })
  } finally {
    useAccount.setState({ busy: false })
  }
}

export async function signOut(): Promise<void> {
  const token = kept?.refreshToken
  access = relay = null
  await keep(null)
  useAccount.setState({ profile: null, error: null })
  tell()
  if (token) await api.revoke(CLIENT, token).catch(() => undefined)
}

/** One refresh at a time: the service ends a sign-in whose refresh token is used twice. */
function accessToken(): Promise<string | null> {
  if (access && access.until > Date.now() + 30_000) return Promise.resolve(access.token)
  return (refreshing ??= (async () => {
    if (!kept) return null
    try {
      await take(await api.refresh(CLIENT, kept.refreshToken))
      return access?.token ?? null
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status === 400 || status === 401) {
        access = relay = null
        await keep(null)
        useAccount.setState({ profile: null, error: t('Your sign-in ended. Sign in again.') })
      }
      return null
    } finally {
      refreshing = null
    }
  })())
}

/** What the official relay takes, null while signed out. */
export async function relayToken(): Promise<string | null> {
  if (relay && relay.until > Date.now() + 30_000) return relay.token
  const token = await accessToken()
  if (!token) return null
  const got = await api.relayToken(token)
  relay = { token: got.token, until: got.expiresAt }
  return got.token
}

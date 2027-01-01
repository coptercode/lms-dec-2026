import axios from 'axios'

export const api = axios.create({
  baseURL: '/api/v1',
  timeout: 15000
})

let accessToken: string | null = null

export function setToken(token: string | null) {
  accessToken = token
}

api.interceptors.request.use(config => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

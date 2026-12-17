import { adminHandlers } from './admin'
import { authHandlers } from './auth'
import { cartHandlers } from './cart'
import { catalogHandlers } from './catalog'

export const handlers = [...catalogHandlers, ...cartHandlers, ...authHandlers, ...adminHandlers]

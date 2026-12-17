import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from '../../api/client'
import type { components } from '../../api/schema'

export type Me = components['schemas']['Me']
export type Address = components['schemas']['Address']
export type CardSummary = components['schemas']['CardSummary']
export type AuthResponse = components['schemas']['AuthResponse']
export type LoginRequest = components['schemas']['LoginRequest']
export type RegisterRequest = components['schemas']['RegisterRequest']
export type UpdateMeRequest = components['schemas']['UpdateMeRequest']
export type ChangePasswordRequest = components['schemas']['ChangePasswordRequest']
export type Order = components['schemas']['Order']
export type OrderSummary = components['schemas']['OrderSummary']
export type OrderSummaryPage = components['schemas']['OrderSummaryPage']

/**
 * Everything user-scoped lives under the 'me' key prefix so sign-out (and a 401)
 * can drop it all with one removeQueries(['me']).
 */
export const ME_KEY = ['me'] as const

export const fetchMe = () => unwrap(api.GET('/me'))
export const postLogin = (body: LoginRequest) => unwrap(api.POST('/auth/login', { body }))
export const postRegister = (body: RegisterRequest) => unwrap(api.POST('/auth/register', { body }))

export function useUpdateMe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateMeRequest) => unwrap(api.PUT('/me', { body })),
    onSuccess: (me) => queryClient.setQueryData(ME_KEY, me),
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => unwrap(api.PUT('/me/password', { body })),
  })
}

export function useMyOrders(page: number, size = 10) {
  return useQuery({
    queryKey: [...ME_KEY, 'orders', { page, size }],
    queryFn: () => unwrap(api.GET('/me/orders', { params: { query: { page, size } } })),
    placeholderData: keepPreviousData,
  })
}

export function useMyOrder(id: number) {
  return useQuery({
    queryKey: [...ME_KEY, 'orders', 'detail', id],
    queryFn: () => unwrap(api.GET('/me/orders/{id}', { params: { path: { id } } })),
    enabled: Number.isInteger(id),
  })
}

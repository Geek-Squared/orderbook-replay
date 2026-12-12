import styled from 'styled-components'
import type { ConnectionStatus } from '../types'

export const StatusText = styled.p`
  font-size: 0.9rem;
  margin: 0 0 0.5rem;
`

export const StatusValue = styled.span<{ $status: ConnectionStatus }>`
  color: ${({ $status }) => ($status === "live" ? "green" : "orange")};
`

export const Tables = styled.div`
  display: flex;
  gap: 2rem;
`
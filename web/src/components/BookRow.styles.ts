import styled from 'styled-components'

export const PriceCell = styled.td<{ $side: "bid" | "ask" }>`
  color: ${({ $side }) => ($side === "bid" ? "green" : "red")};
`
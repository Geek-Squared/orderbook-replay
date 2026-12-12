import { memo } from 'react'
import { PriceCell } from './BookRow.styles'

// React only re-renders a row when its price, qty or side changes.
const BookRow = memo(function BookRow({ price, qty, side }: { price: string; qty: string; side: "bid" | "ask" }) {
  return (
    <tr>
      <PriceCell $side={side}>{price}</PriceCell>
      <td>{qty}</td>
    </tr>
  )
})

export default BookRow
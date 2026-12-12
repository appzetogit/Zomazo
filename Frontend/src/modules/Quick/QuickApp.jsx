import { Navigate, Route, Routes } from "react-router-dom"
import { QuickLocationProvider } from "./context/QuickLocationContext"
import { QuickCartProvider } from "./context/QuickCartContext"
import { QuickFavoritesProvider } from "./context/QuickFavoritesContext"
import QuickHeader from "./components/QuickHeader"
import { CartBar, ReplaceStoreDialog } from "./components/CartBar"
import Home from "./pages/Home"
import Browse from "./pages/Browse"
import StorePage from "./pages/StorePage"
import Stores from "./pages/Stores"
import CartPage from "./pages/CartPage"
import { OrderDetail, OrdersList } from "./pages/Orders"
import Favorites from "./pages/Favorites"
import ReferEarn from "./pages/ReferEarn"
import Account from "./pages/Account"

/**
 * Quick commerce for customers, at /quick.
 *
 * Groceries and daily essentials from stores near the customer, delivered in
 * minutes, on the existing quick-commerce backend (/api/v1/qc). The look is
 * the warehouses Quick storefront's; the data model is quick commerce's own:
 * stores near you, one store per order.
 *
 * Paths below are relative to the /quick mount; links inside the module are
 * written as absolute /quick/... paths.
 */
export default function QuickApp() {
  return (
    <QuickLocationProvider>
      <QuickCartProvider>
        <QuickFavoritesProvider>
          <div className="wh-desktop min-h-screen bg-[#F5F5F5] pb-24 text-wh-text">
            <QuickHeader />
            <main>
              <Routes>
                <Route index element={<Home />} />
                <Route path="category/:categoryId" element={<Browse mode="category" />} />
                <Route path="search" element={<Browse mode="search" />} />
                <Route path="stores" element={<Stores />} />
                <Route path="store/:storeId" element={<StorePage />} />
                <Route path="cart" element={<CartPage />} />
                <Route path="orders" element={<OrdersList />} />
                <Route path="orders/:orderId" element={<OrderDetail />} />
                <Route path="favorites" element={<Favorites />} />
                <Route path="refer" element={<ReferEarn />} />
                <Route path="account" element={<Account />} />
                <Route path="*" element={<Navigate to="/quick" replace />} />
              </Routes>
            </main>
            <CartBar />
            <ReplaceStoreDialog />
          </div>
        </QuickFavoritesProvider>
      </QuickCartProvider>
    </QuickLocationProvider>
  )
}

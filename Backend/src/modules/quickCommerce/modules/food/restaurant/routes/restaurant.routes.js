import { uploadAttachmentRateLimiter as uploadAttachmentLimiter } from '../../../../../../middleware/rateLimit.js';
import express from 'express';
import { upload } from '../../../../middleware/upload.js';
import {
    registerRestaurantController,
    createOnboardingFeeOrderController,
    listApprovedRestaurantsController,
    getApprovedRestaurantController,
    listPublicOffersController,
    getCurrentRestaurantController,
    getRestaurantCommissionRateController,
    updateRestaurantProfileController,
    updateRestaurantAcceptingOrdersController,
    updateCurrentRestaurantDiningSettingsController,
    uploadRestaurantProfileImageController,
    uploadRestaurantMenuImageController,
    uploadRestaurantCoverImagesController,
    uploadRestaurantMenuImagesController,
    getRestaurantComplaintsController,
    uploadRestaurantAttachmentController,
    deleteCurrentRestaurantAccountController,
    registerUnregisteredRestaurantController,
    getRestaurantSubscriptionHistoryController
} from '../controllers/restaurant.controller.js';
import {
    createRestaurantOfferController,
    listRestaurantOffersController,
    deleteRestaurantOfferController,
    updateRestaurantOfferStatusController,
    updateRestaurantOfferController
} from '../controllers/restaurantOffer.controller.js';
import {
    createRestaurantSupportTicketController,
    listRestaurantSupportTicketsController
} from '../controllers/supportTicket.controller.js';
import {
    createWithdrawalRequestController,
    listMyWithdrawalsController
} from '../controllers/withdrawal.controller.js';
import {
    getSubscriptionOverviewController,
    listSubscriptionInvoicesController,
    getSubscriptionInvoiceController,
    listSubscriptionTransactionsController,
    createSubscriptionPaymentLinkController,
    getSubscriptionPaymentLinkStatusController,
} from '../controllers/subscription.controller.js';
import {
    listCategoriesController,
    createCategoryController,
    updateCategoryController,
    deleteCategoryController
} from '../controllers/restaurantCategory.controller.js';
import {
    getFreebieOfferController,
    updateFreebieOfferController,
    getBogoOfferController,
    updateBogoOfferController,
    listCombosController,
    createComboController,
    updateComboController,
    deleteComboController,
} from '../controllers/sellerOffers.controller.js';
import { getMenuController, updateMenuController, getPublicRestaurantMenuController } from '../controllers/restaurantMenu.controller.js';
import { listPublicFoodsController } from '../controllers/publicFoods.controller.js';
import { getPublicRestaurantAddonsController } from '../controllers/publicAddons.controller.js';
import * as feedbackExperienceController from '../../admin/controllers/feedbackExperience.controller.js';
import {
    getOutletTimingsByRestaurantIdController,
    getCurrentRestaurantOutletTimingsController,
    upsertCurrentRestaurantOutletTimingsController
} from '../controllers/outletTimings.controller.js';
import {
    createRestaurantFoodController,
    deleteRestaurantFoodController,
    updateRestaurantFoodController,
    updateRestaurantFoodStockController,
    listLowStockFoodsController,
    getAnalyticsController
} from '../controllers/restaurantFood.controller.js';
import {
    listAddonsController,
    createAddonController,
    updateAddonController,
    deleteAddonController
} from '../controllers/restaurantAddon.controller.js';
import {
    downloadBulkMenuTemplateController,
    uploadBulkMenuController
} from '../controllers/bulkUpload.controller.js';
import * as orderController from '../../orders/controllers/order.controller.js';
import { fillPrescriptionOrderController, submitPrescriptionBillController, dispatchPrescriptionOrderController } from '../../orders/controllers/prescriptionOrder.controller.js';
import {
    claimPrescriptionRequestController,
    declinePrescriptionRequestController,
    listPharmacyRequestsController,
} from '../../orders/controllers/prescriptionRequest.controller.js';
import { authMiddleware, optionalAuth } from '../../../../core/auth/auth.middleware.js';
import { stockRouter } from '../../admin/routes/stock.routes.js';
import { sendError } from '../../../../utils/response.js';
import { getRestaurantFinanceController } from '../controllers/restaurantFinance.controller.js';
import {
    listBannersController,
    uploadBannersController,
    deleteBannerController,
    reorderBannersController,
    getMediaController,
    uploadCoverImageController,
    uploadGalleryImagesController,
    deleteGalleryImageController
} from '../controllers/restaurantBanner.controller.js';
import { listBannersForRestaurantAppController } from '../../admin/controllers/restaurantAppBanner.controller.js';

import { cacheResponse, invalidateCache } from '../../../../middleware/cache.js';
import { makeSellerOrderReportController } from '../../../../../../core/finance/sellerOrderReport.js';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodTransaction } from '../../orders/models/foodTransaction.model.js';

const router = express.Router();

const requireRestaurant = (req, res, next) => {
    if (req.user?.role !== 'RESTAURANT') {
        return sendError(res, 403, 'Restaurant access required');
    }
    next();
};

const uploadFields = upload.fields([
    { name: 'profileImage', maxCount: 1 },
    { name: 'panImage', maxCount: 1 },
    { name: 'gstImage', maxCount: 1 },
    { name: 'fssaiImage', maxCount: 1 },
    // Medical stores: the drug licence a pharmacy must produce to be approved.
    { name: 'drugLicenseImage', maxCount: 1 },
    { name: 'pharmacistCertificateImage', maxCount: 1 },
    { name: 'businessRegistrationImage', maxCount: 1 },
    // Store photos. The front one is how an admin checks the shop is real.
    { name: 'storeFrontImage', maxCount: 1 },
    { name: 'storeInsideImage', maxCount: 1 },
    { name: 'storeSignboardImage', maxCount: 1 },
    { name: 'menuImages', maxCount: 10 },
    // Onboarding: main cover + premises gallery (gallery is shown to the rider at pickup).
    { name: 'coverImage', maxCount: 1 },
    { name: 'galleryImages', maxCount: 10 }
]);

router.post('/register', uploadFields, registerRestaurantController);
router.post('/onboarding-fee/order', createOnboardingFeeOrderController);
router.post('/unregistered', registerUnregisteredRestaurantController);
// Open to not-yet-registered restaurants (the signup form uploads here), so it
// is rate-limited: anonymous callers could fill storage without a bound.
router.post('/upload-attachment', uploadAttachmentLimiter, upload.single('file'), uploadRestaurantAttachmentController);

// Public: approved restaurants list (for user app)
/*
 * Cache lifetimes for the public endpoints. They are a BACKSTOP: every write
 * that changes a price, an availability toggle or an approval clears these keys
 * at once. The TTL only covers changes made outside those paths (a direct
 * database edit, a script), and at five to ten minutes such a change looked
 * broken. A minute still absorbs the burst of requests a home screen fires.
 */
const PRICE_TTL = 60;
const SLOW_TTL = 600;

router.get('/restaurants', cacheResponse(PRICE_TTL, 'restaurants'), listApprovedRestaurantsController);
router.get('/restaurants/:id', cacheResponse(PRICE_TTL, 'restaurant_detail'), getApprovedRestaurantController);
router.get('/restaurants/:id/menu', cacheResponse(PRICE_TTL, 'restaurant_menu'), getPublicRestaurantMenuController);
router.get('/public/foods', cacheResponse(PRICE_TTL, 'public_foods'), listPublicFoodsController);
router.get('/restaurants/:id/outlet-timings', cacheResponse(SLOW_TTL, 'restaurant_timings'), getOutletTimingsByRestaurantIdController);
router.get('/offers', optionalAuth, listPublicOffersController);
// Public: categories list (zone-aware; returns zone categories + global)
router.get('/categories/public', cacheResponse(SLOW_TTL, 'categories'), listCategoriesController);

// Restaurant dashboard/profile (Bearer token + RESTAURANT role)
router.get('/current', authMiddleware, requireRestaurant, getCurrentRestaurantController);
// The shared panel's item form previews what a product earns. The food-only
// seller settings (tax-settings, service-radius) are NOT mirrored here:
// quick-commerce pricing and serviceability read neither, so the panel hides
// those screens for these sellers instead.
router.get('/commission', authMiddleware, requireRestaurant, getRestaurantCommissionRateController);
// Buy-one-get-one products, a free item over a spend, and combos, on food's
// screens and rules over this store's own data (sellerOffers.controller.js).
router.get('/freebie-offer', authMiddleware, requireRestaurant, getFreebieOfferController);
router.put('/freebie-offer', authMiddleware, requireRestaurant, updateFreebieOfferController);
router.get('/bogo-offer', authMiddleware, requireRestaurant, getBogoOfferController);
router.put('/bogo-offer', authMiddleware, requireRestaurant, updateBogoOfferController);
router.get('/combos', authMiddleware, requireRestaurant, listCombosController);
router.post('/combos', authMiddleware, requireRestaurant, createComboController);
router.put('/combos/:comboId', authMiddleware, requireRestaurant, updateComboController);
router.delete('/combos/:comboId', authMiddleware, requireRestaurant, deleteComboController);
/**
 * Account deletion, initiated by the seller themselves.
 *
 * The controller has existed all along and was imported here, but never given
 * a route -- so the only way to close an account was to ask someone with
 * database access. Google Play and the App Store both require deletion to be
 * reachable from inside the app, which made this a submission blocker rather
 * than a missing convenience.
 */
router.delete('/current', authMiddleware, requireRestaurant, deleteCurrentRestaurantAccountController);
// The shared panel calls the food name (/profile/account, rewritten to /qc), so
// without this alias a store's "Delete account" hit a 404.
router.delete('/profile/account', authMiddleware, requireRestaurant, deleteCurrentRestaurantAccountController);
router.patch('/profile', authMiddleware, requireRestaurant, async (req, res, next) => {
    // Invalidate caches when profile is updated
    await invalidateCache('restaurants:*');
    await invalidateCache('restaurant_detail:*');
    next();
}, updateRestaurantProfileController);
router.patch('/availability', authMiddleware, requireRestaurant, async (req, res, next) => {
    await invalidateCache('restaurants:*');
    await invalidateCache('restaurant_detail:*');
    next();
}, updateRestaurantAcceptingOrdersController);
router.patch('/dining-settings', authMiddleware, requireRestaurant, async (req, res, next) => {
    await invalidateCache('restaurants:*');
    next();
}, updateCurrentRestaurantDiningSettingsController);

router.get('/outlet-timings', authMiddleware, requireRestaurant, getCurrentRestaurantOutletTimingsController);
router.put('/outlet-timings', authMiddleware, requireRestaurant, upsertCurrentRestaurantOutletTimingsController);
router.get('/finance', authMiddleware, requireRestaurant, getRestaurantFinanceController);
// Orders and earnings for a date range: ?from=YYYY-MM-DD&to=YYYY-MM-DD, with
// &format=csv for the download. Same builder as the food router, on qc_*.
router.get('/reports/orders', authMiddleware, requireRestaurant,
    makeSellerOrderReportController({ Order: FoodOrder, Transaction: FoodTransaction, label: 'store-orders' }));
router.post('/withdraw', authMiddleware, requireRestaurant, createWithdrawalRequestController);
router.get('/withdrawals', authMiddleware, requireRestaurant, listMyWithdrawalsController);
router.get('/subscription-history', authMiddleware, requireRestaurant, getRestaurantSubscriptionHistoryController);
// New calendar-month postpaid subscription endpoints
router.get('/subscription/overview', authMiddleware, requireRestaurant, getSubscriptionOverviewController);
router.get('/subscription/invoices', authMiddleware, requireRestaurant, listSubscriptionInvoicesController);
// The seller settles their own due, which releases the payout it locks.
router.post('/subscription/invoices/:invoiceId/pay/link', authMiddleware, requireRestaurant, createSubscriptionPaymentLinkController);
router.get('/subscription/invoices/:invoiceId/pay/link/:linkId', authMiddleware, requireRestaurant, getSubscriptionPaymentLinkStatusController);
router.get('/subscription/invoices/:invoiceId', authMiddleware, requireRestaurant, getSubscriptionInvoiceController);
router.get('/subscription/transactions', authMiddleware, requireRestaurant, listSubscriptionTransactionsController);
router.post(
    '/profile/profile-image',
    authMiddleware,
    requireRestaurant,
    upload.single('file'),
    async (req, res, next) => {
        await invalidateCache('restaurants:*');
        await invalidateCache('restaurant_detail:*');
        next();
    },
    uploadRestaurantProfileImageController
);
router.post(
    '/profile/menu-image',
    authMiddleware,
    requireRestaurant,
    upload.single('file'),
    async (req, res, next) => {
        await invalidateCache('restaurant_menu:*');
        next();
    },
    uploadRestaurantMenuImageController
);
router.post(
    '/profile/cover-images',
    authMiddleware,
    requireRestaurant,
    upload.array('files', 20),
    async (req, res, next) => {
        await invalidateCache('restaurant_detail:*');
        next();
    },
    uploadRestaurantCoverImagesController
);
router.post(
    '/profile/menu-images',
    authMiddleware,
    requireRestaurant,
    upload.array('files', 20),
    async (req, res, next) => {
        await invalidateCache('restaurant_menu:*');
        next();
    },
    uploadRestaurantMenuImagesController
);

// Admin-managed promo banners shown INSIDE the restaurant partner app.
router.get('/app-banners', authMiddleware, requireRestaurant, listBannersForRestaurantAppController);

// Main cover image + premises gallery. The gallery is surfaced to the delivery partner
// at pickup so they can visually identify the shop.
router.get('/media', authMiddleware, requireRestaurant, getMediaController);
router.post('/media/cover-image', authMiddleware, requireRestaurant, upload.single('file'), uploadCoverImageController);
router.post('/media/gallery', authMiddleware, requireRestaurant, upload.array('files', 10), uploadGalleryImagesController);
router.delete('/media/gallery', authMiddleware, requireRestaurant, deleteGalleryImageController);

// Banners shown on the public restaurant page (/restaurants/:id -> coverImages).
// Separate from /profile/cover-images, which resets the restaurant to 'pending' and is
// only appropriate during onboarding — routine banner edits must not take a live
// restaurant offline.
router.get('/banners', authMiddleware, requireRestaurant, listBannersController);
router.post(
    '/banners',
    authMiddleware,
    requireRestaurant,
    upload.array('files', 10),
    uploadBannersController
);
router.delete('/banners', authMiddleware, requireRestaurant, deleteBannerController);
router.patch('/banners/order', authMiddleware, requireRestaurant, reorderBannersController);

// Categories (restaurant dashboard). Read-only for item creation, CRUD for Menu Categories page.
router.get('/categories', authMiddleware, requireRestaurant, listCategoriesController);
router.post('/categories', authMiddleware, requireRestaurant, createCategoryController);
router.patch('/categories/:id', authMiddleware, requireRestaurant, updateCategoryController);
router.delete('/categories/:id', authMiddleware, requireRestaurant, deleteCategoryController);

/*
 * A seller's product write drops the customer caches AFTER it succeeds. They
 * were dropped before the write, so a customer request landing in between
 * re-cached the old price for another minute, and the product feed
 * (public_foods) was never dropped at all.
 */
const PRODUCT_CACHES = ['restaurant_menu:*', 'search_products:*', 'public_foods:*'];
const clearProductCachesAfterWrite = (req, res, next) => {
    res.on('finish', () => {
        if (res.statusCode >= 400) return;
        Promise.all(PRODUCT_CACHES.map((p) => invalidateCache(p))).catch(() => {});
    });
    next();
};

// Menu (restaurant dashboard) - only fields needed by UI
router.get('/menu', authMiddleware, requireRestaurant, getMenuController);
router.patch('/menu', authMiddleware, requireRestaurant, clearProductCachesAfterWrite, updateMenuController);

// Feedback (restaurant dashboard)
router.post('/feedback-experience', authMiddleware, requireRestaurant, feedbackExperienceController.createFeedbackExperience);

// Public: restaurant add-ons (user app)
router.get('/restaurants/:id/addons', cacheResponse(SLOW_TTL, 'restaurant_addons'), getPublicRestaurantAddonsController);

// Foods (restaurant creates/updates items -> stored in food_items collection)
router.post('/foods', authMiddleware, requireRestaurant, clearProductCachesAfterWrite, createRestaurantFoodController);
// Declared before /foods/:id so "stock" and "low-stock" are not swallowed as ids.
router.patch('/foods/stock', authMiddleware, requireRestaurant, clearProductCachesAfterWrite, updateRestaurantFoodStockController);
router.get('/foods/low-stock', authMiddleware, requireRestaurant, listLowStockFoodsController);
router.get('/analytics', authMiddleware, requireRestaurant, getAnalyticsController);

router.delete('/foods/:id', authMiddleware, requireRestaurant, clearProductCachesAfterWrite, deleteRestaurantFoodController);

router.patch('/foods/:id', authMiddleware, requireRestaurant, clearProductCachesAfterWrite, updateRestaurantFoodController);

// Bulk Menu Upload
router.get('/bulk-upload/template', authMiddleware, requireRestaurant, downloadBulkMenuTemplateController);
router.post('/bulk-upload', authMiddleware, requireRestaurant, upload.single('file'), uploadBulkMenuController);

// Add-ons (restaurant dashboard) - approval handled by admin
// The public add-on list is cached for ten minutes; switching one off or
// deleting it must drop that copy, or customers keep being offered it.
const clearAddonCache = async (req, res, next) => {
    await invalidateCache('restaurant_addons:*');
    next();
};
router.get('/addons', authMiddleware, requireRestaurant, listAddonsController);
router.post('/addons', authMiddleware, requireRestaurant, clearAddonCache, createAddonController);
router.patch('/addons/:id', authMiddleware, requireRestaurant, clearAddonCache, updateAddonController);
router.delete('/addons/:id', authMiddleware, requireRestaurant, clearAddonCache, deleteAddonController);

// Orders (restaurant dashboard)
router.get('/orders', authMiddleware, requireRestaurant, orderController.listOrdersRestaurantController);
router.get('/orders/:orderId', authMiddleware, requireRestaurant, orderController.getOrderByIdRestaurantController);
router.patch('/orders/:orderId/status', authMiddleware, requireRestaurant, orderController.updateOrderStatusRestaurantController);
// Medical orders: the seller reviews the customer's prescription before the order
// can be accepted. Declared next to the status route because they are the two halves
// of the same decision for a pharmacy.
router.patch('/orders/:orderId/prescription', authMiddleware, requireRestaurant, orderController.reviewOrderPrescriptionController);
// The pharmacist enters what they will dispense, which is what gives a
// prescription-only order its price. Separate from accepting it: the customer is
// told the total before the order is taken on.
router.patch('/orders/:orderId/fill', authMiddleware, requireRestaurant, fillPrescriptionOrderController);
// The paper bill and its total. This is what the customer is shown and asked to
// pay, so it is the pharmacist's last chance to change the amount: once the
// customer approves it, re-billing is refused.
router.patch('/orders/:orderId/prescription-bill', authMiddleware, requireRestaurant, submitPrescriptionBillController);
// The sealed packet, photographed as it is handed over. Refused until the
// customer has paid the bill above.
router.patch('/orders/:orderId/prescription-dispatch', authMiddleware, requireRestaurant, dispatchPrescriptionOrderController);
router.post('/orders/:orderId/resend-notification', authMiddleware, requireRestaurant, orderController.resendDeliveryNotificationRestaurantController);

/*
 * Prescriptions broadcast to every pharmacy nearby, which this shop may take.
 *
 * Not under /orders: there is no order yet. Accepting is what creates one --
 * for this pharmacy alone -- and it closes the request for everybody else, so
 * two shops cannot dispense the same prescription.
 */
router.get('/medical/requests', authMiddleware, requireRestaurant, listPharmacyRequestsController);
router.post('/medical/requests/:requestId/accept', authMiddleware, requireRestaurant, claimPrescriptionRequestController);
router.post('/medical/requests/:requestId/decline', authMiddleware, requireRestaurant, declinePrescriptionRequestController);

// Complaints (restaurant dashboard)
router.get('/complaints', authMiddleware, requireRestaurant, getRestaurantComplaintsController);
router.post('/support/tickets', authMiddleware, requireRestaurant, createRestaurantSupportTicketController);
router.get('/support/tickets', authMiddleware, requireRestaurant, listRestaurantSupportTicketsController);

// Offers (restaurant dashboard)
router.get('/my-offers', authMiddleware, requireRestaurant, listRestaurantOffersController);
router.post('/my-offers', authMiddleware, requireRestaurant, createRestaurantOfferController);
router.patch('/my-offers/:id/status', authMiddleware, requireRestaurant, updateRestaurantOfferStatusController);
router.patch('/my-offers/:id', authMiddleware, requireRestaurant, updateRestaurantOfferController);
router.delete('/my-offers/:id', authMiddleware, requireRestaurant, deleteRestaurantOfferController);

// The store's own stock page: its products only (admin/services/stock.service.js).
router.use('/stock', authMiddleware, requireRestaurant, stockRouter({ scope: 'restaurant' }));

export default router;

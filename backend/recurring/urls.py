from rest_framework.routers import SimpleRouter

from .views import RuleViewSet

router = SimpleRouter()
router.register("rules", RuleViewSet)
urlpatterns = router.urls

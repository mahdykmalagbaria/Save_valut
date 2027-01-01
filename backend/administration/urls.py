from django.urls import path

from .views import Overview, UpdateSettings, UpdateUser, Users

urlpatterns = [
    path("admin/overview/", Overview.as_view()),
    path("admin/users/", Users.as_view()),
    path("admin/users/<int:pk>/", UpdateUser.as_view()),
    path("admin/settings/", UpdateSettings.as_view()),
]

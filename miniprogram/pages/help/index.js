const config = require('../../utils/config');

Page({
  data: {
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    mapSource: config.MAP_SOURCE
  }
});

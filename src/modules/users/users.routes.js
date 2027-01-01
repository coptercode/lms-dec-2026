const express = require('express');
const controller = require('./users.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { updateUserSchema, createParentLinkSchema, updateParentLinkStatusSchema } = require('./users.schema');

const router = express.Router();
router.use(authenticate);

router.get('/my-children', authorize('parent'), controller.getMyChildren);

const adminRoles = authorize('super_admin');

router.get('/', adminRoles, controller.listUsers);
router.get('/parent-links', adminRoles, controller.listParentLinks);
router.post('/parent-links', adminRoles, validate(createParentLinkSchema), controller.createParentLink);
router.patch('/parent-links/:id/status', adminRoles, validate(updateParentLinkStatusSchema), controller.updateParentLinkStatus);
router.delete('/parent-links/:id', adminRoles, controller.deleteParentLink);

router.get('/:id', adminRoles, controller.getUserById);
router.patch('/:id', adminRoles, validate(updateUserSchema), controller.updateUser);
router.post('/:id/issue-activation', adminRoles, controller.issueActivation);
router.post('/:id/issue-password-reset', adminRoles, controller.issuePasswordReset);

module.exports = router;

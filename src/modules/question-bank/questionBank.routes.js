const express = require('express');
const controller = require('./questionBank.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createQuestionBankItemSchema,
  updateQuestionBankItemSchema,
} = require('./questionBank.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', staffRoles, controller.listBankItems);
router.get('/:id', staffRoles, controller.getBankItem);
router.post('/', staffRoles, validate(createQuestionBankItemSchema), controller.createBankItem);
router.patch('/:id', staffRoles, validate(updateQuestionBankItemSchema), controller.updateBankItem);
router.post('/:id/archive', staffRoles, controller.archiveBankItem);
router.post('/:id/restore', staffRoles, controller.restoreBankItem);
router.delete('/:id', staffRoles, controller.deleteBankItem);

module.exports = router;

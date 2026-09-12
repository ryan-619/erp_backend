export const crudFactory = (schema, modelName) => {
  const getModel = (db) => {
    try {
      return db.model(modelName);
    } catch {
      schema.set('autoIndex', true); // keep on so newly-added indexes build on the live DB
      return db.model(modelName, schema);
    }
  };


  const getSimpleUniqueFields = () => {
    const fields = [];
    schema.eachPath((pathName, schemaType) => {
      if (schemaType.options && schemaType.options.unique) {
        fields.push(pathName);
      }
    });
    return fields;
  };

  const getCompoundUniqueIndexes = () => {
    return (schema._indexes || []).filter(([fields, options]) => options && options.unique);
  };

  const checkSimpleUnique = async (Model, body, excludeId = null) => {
    const uniqueFields = getSimpleUniqueFields();
    for (const field of uniqueFields) {
      if (body[field] !== undefined && body[field] !== null && body[field] !== '') {
        const query = { [field]: body[field] };
        if (excludeId) query._id = { $ne: excludeId };
        const existing = await Model.findOne(query);
        if (existing) {
          return {
            isDuplicate: true,
            message: `'${body[field]}' already exists. ${field} must be unique.`
          };
        }
      }
    }
    return { isDuplicate: false };
  };

  const checkCompoundUnique = async (Model, body, excludeId = null) => {
    const compoundIndexes = getCompoundUniqueIndexes();
    for (const [indexFields] of compoundIndexes) {
      const fields = Object.keys(indexFields);

      const allPresent = fields.every(f => body[f] !== undefined && body[f] !== null && body[f] !== '');
      if (!allPresent) continue;

      const query = {};
      fields.forEach(f => { query[f] = body[f]; });
      if (excludeId) query._id = { $ne: excludeId };

      const existing = await Model.findOne(query);
      if (existing) {
        if (fields.includes('roll_number') && body.class_name) {
          return {
            isDuplicate: true,
            message: `Roll number '${body.roll_number}' already exists in ${body.class_name}`
          };
        }
        if (fields.includes('email') && body.class_name) {
          return {
            isDuplicate: true,
            message: `Email '${body.email}' already exists in ${body.class_name}`
          };
        }
        if (fields.includes('mobile') && body.class_name) {
          return {
            isDuplicate: true,
            message: `Mobile '${body.mobile}' already exists in ${body.class_name}`
          };
        }
        const valueStr = fields.map(f => `${f}: '${body[f]}'`).join(', ');
        return {
          isDuplicate: true,
          message: `Duplicate entry — ${valueStr} already exists`
        };
      }
    }
    return { isDuplicate: false };
  };

  const formatDuplicateError = (err) => {
    const keyValue = err.keyValue || {};
    const fields   = Object.keys(keyValue);

    if (fields.includes('roll_number') && keyValue.class_name) {
      return `Roll number '${keyValue.roll_number}' already exists in ${keyValue.class_name}`;
    }
    if (fields.includes('email') && keyValue.class_name) {
      return `Email '${keyValue.email}' already exists in ${keyValue.class_name}`;
    }
    if (fields.includes('mobile') && keyValue.class_name) {
      return `Mobile '${keyValue.mobile}' already exists in ${keyValue.class_name}`;
    }
    if (fields.includes('class_name')) {
      return `Class '${keyValue.class_name}' already exists`;
    }
    if (fields.includes('email')) {
      return `Email '${keyValue.email}' already exists`;
    }

    const valueStr = fields.map(f => `${f}: '${keyValue[f]}'`).join(', ');
    return `Duplicate entry — ${valueStr} already exists`;
  };

  return {

    getAll: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);
        const page  = Math.max(1, parseInt(req.query.page)  || 1);
        // Cap raised to 500 so callers can pull a full class/section in one bulk fetch.
        const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 25));
        const skip  = (page - 1) * limit;

        // Generic bulk filtering: any query param that matches a real schema
        // field is applied as an equality filter (Mongoose casts strings to the
        // field's type). Control params are ignored. This gives every list
        // endpoint filter-by-field for free, e.g. /students?class_name=Class 1&section=A
        const RESERVED = new Set(['page', 'limit', 'sort', 'order', 'search']);
        const filter = {};
        for (const [key, val] of Object.entries(req.query)) {
          if (RESERVED.has(key) || val === undefined || val === '') continue;
          if (schema.path(key)) filter[key] = val;
        }
        // Hide soft-deleted records ({deleted_at:null} matches null AND missing).
        filter.deleted_at = null;

        // A route may attach a mandatory scope (see scopeToOwnRecord in
        // middleware/authMiddleware.js). It is applied LAST so a caller
        // cannot widen it back out with a query parameter.
        if (req.scopeFilter) Object.assign(filter, req.scopeFilter);

        const [total, data] = await Promise.all([
          Model.countDocuments(filter),
          Model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        ]);

        const totalPages = Math.ceil(total / limit);

        res.json({
          success: true,
          data,
          pagination: {
            total,
            page,
            limit,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
          }
        });
      } catch (err) {
        res.status(500).json({ success: false, message: err.message });
      }
    },

    getById: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);
        // Filter deleted_at at the DB level — deleted_at isn't in most schemas,
        // so a post-fetch check on the hydrated doc would be stripped away.
        const data  = await Model.findOne({ _id: req.params.id, deleted_at: null });
        if (!data) return res.status(404).json({ success: false, message: `${modelName} not found` });
        res.json({ success: true, data });
      } catch (err) {
       
        if (err.name === 'CastError') {
          return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },

    create: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);

        const simpleCheck = await checkSimpleUnique(Model, req.body);
        if (simpleCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: simpleCheck.message });
        }

        const compoundCheck = await checkCompoundUnique(Model, req.body);
        if (compoundCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: compoundCheck.message });
        }

        const data = await Model.create(req.body);
        res.status(201).json({
          success: true,
          message: `${modelName} created successfully`,
          data
        });
      } catch (err) {

        if (err.code === 11000) {
          return res.status(409).json({
            success: false,
            message: formatDuplicateError(err)
          });
        }

        if (err.name === 'ValidationError') {
          const messages = Object.values(err.errors).map(e => e.message);
          return res.status(400).json({ success: false, message: messages.join(', ') });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },

    update: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);

        const simpleCheck = await checkSimpleUnique(Model, req.body, req.params.id);
        if (simpleCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: simpleCheck.message });
        }

        const compoundCheck = await checkCompoundUnique(Model, req.body, req.params.id);
        if (compoundCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: compoundCheck.message });
        }

        const data = await Model.findByIdAndUpdate(
          req.params.id, req.body, { new: true, runValidators: true }
        );
        if (!data) return res.status(404).json({ success: false, message: `${modelName} not found` });
        res.json({ success: true, message: `${modelName} updated successfully`, data });
      } catch (err) {
        if (err.code === 11000) {
          return res.status(409).json({
            success: false,
            message: formatDuplicateError(err)
          });
        }
        if (err.name === 'ValidationError') {
          const messages = Object.values(err.errors).map(e => e.message);
          return res.status(400).json({ success: false, message: messages.join(', ') });
        }
        if (err.name === 'CastError') {
          return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },

    delete: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);
        // Soft delete: stamp deleted_at instead of physically removing the
        // record, so students/staff/fees/results are recoverable and their
        // child records aren't orphaned. getAll/getById filter these out.
        // strict:false lets us set the field even on schemas that don't
        // declare it, keeping this generic across every module.
        const data = await Model.findOneAndUpdate(
          { _id: req.params.id, deleted_at: null },
          { $set: { deleted_at: new Date() } },
          { new: true, strict: false }
        );
        if (!data) return res.status(404).json({ success: false, message: `${modelName} not found` });
        res.json({ success: true, message: `${modelName} deleted successfully` });
      } catch (err) {
        if (err.name === 'CastError') {
          return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },
  };
};
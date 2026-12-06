import sys

if sys.argv[1:2] == ["payments"]:  # its own CLI, so engine/run.py (a hot file) stays as it is
    from engine.payment_run import main as payments
    payments(sys.argv[2:])
elif sys.argv[1:2] == ["xero"]:
    from engine.connectors.xero_sync import main as xero_main
    xero_main(sys.argv[2:])
else:
    from engine.run import main
    main()

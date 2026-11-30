@settings @flow:demo-controls
Feature: Demo controls

  @smoke
  Scenario: Demo mode and the demo controls are visible
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the settings page
    Then I see the demo mode banner
    And I see the demo reset controls
    And I see the demo packet controls
    And I see the demo evals controls

  Scenario: Advisor loads the demo packet from settings
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the settings page
    And I load the demo packet from settings
    Then I land on a claim detail page
    And I see "policy.pdf"
    And I see "invoice.pdf"

  Scenario: Advisor simulates the client reply from settings
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the settings page
    And I load the demo packet from settings
    Then I land on a claim detail page
    And I remember the demo claim
    And I eventually see the claim state "Documents pending"
    When I open the settings page
    And I simulate the client reply for the demo claim from settings
    Then I see the client reply was added
    When I open the replied claim
    Then I eventually see the claim state "Coverage checked"
